/**
 * Which fetches go first when more are waiting than may run.
 *
 * `high` is for a picture something on screen is waiting for; `normal`
 * is everything else, off-screen pictures included. Within a priority,
 * first come, first served.
 */
export type FetchPriority = 'high' | 'normal';

export interface FetchQueueOptions {
  /**
   * How many fetches may be open at once. The rest wait their turn.
   * 16 by default: see `FetchQueue` for why.
   */
  concurrency?: number;
  /**
   * How many of them may go to one host at once. 4 by default: see
   * `FetchQueue` for why. Never more than `concurrency`.
   */
  perHost?: number;
  /**
   * How long one fetch may run, in milliseconds, from when it starts
   * (not from when it was queued) until it settles. Past it the fetch
   * is aborted and rejects with a `FetchTimeoutError`. 20 000 by
   * default; 0 or `Infinity` turns it off.
   */
  timeoutMs?: number;
}

export interface FetchTaskOptions {
  /** `normal` by default. */
  priority?: FetchPriority;
  /** What the timeout error names: the url, usually. */
  label?: string;
  /**
   * The host the fetch goes to (`example.com:8080`), which `perHost`
   * counts by. The default resolvers pass their source's. Left out, the
   * fetch counts against no host.
   */
  host?: string;
}

/** A fetch in a `FetchQueue`: waiting, running or settled. */
export interface QueuedFetch<T> {
  /** Settles with the task, or rejects when it times out or is cancelled. */
  readonly promise: Promise<T>;
  /**
   * Stops it: taken out of the queue if it has not started, aborted if
   * it has. Its promise rejects with an `AbortError`. Nothing once it
   * has settled.
   */
  cancel(): void;
  /** Moves a waiting fetch to another priority. Nothing once it has started. */
  setPriority(priority: FetchPriority): void;
}

/**
 * A fetch that ran out of time. Worth trying again later, unlike a 404:
 * the server may only have been restarting or busy.
 */
export class FetchTimeoutError extends Error {
  override readonly name = 'FetchTimeoutError';
  constructor(
    readonly label: string,
    readonly timeoutMs: number
  ) {
    super(`Fetching '${label}' timed out after ${Math.round(timeoutMs / 1000)} s.`);
  }
}

const DEFAULT_CONCURRENCY = 16;
const DEFAULT_PER_HOST = 4;
const DEFAULT_TIMEOUT_MS = 20_000;

interface Task {
  readonly run: (signal: AbortSignal) => Promise<unknown>;
  readonly label: string;
  readonly host: string;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: unknown) => void;
  priority: FetchPriority;
  state: 'waiting' | 'running' | 'done';
  controller: AbortController | null;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * Fetches, at most so many at once, each with a time limit.
 *
 * **Why a queue.** A browser page has a cap on the requests it may have
 * open, and past it Chrome fails every new one, from anywhere in the
 * page, with `net::ERR_INSUFFICIENT_RESOURCES`. A screen of 2000
 * pictures used to start 2000 fetches at once; against a server that
 * had stalled they all stayed open, and the page's other requests (an
 * agent's tools, in the case that found it) failed with them. Queued,
 * a thread holds at most `concurrency` open whatever it shows.
 *
 * **Why 16.** Enough to keep a few hosts busy at once, and far under
 * any per-page cap, so the page's own requests always have room, even
 * with a queue in each of its workers.
 *
 * **Why 4 to a host.** Chrome opens at most 6 connections to a host over
 * HTTP/1.1, for the page and its workers together, and a request that
 * gets no answer keeps its connection. With 6 pictures stalled on the
 * dev server that also answers the page's own requests, those requests
 * (an agent's tool calls, in the case that found it) waited behind the
 * pictures until they timed out. 4 leaves the page 2.
 *
 * **Why a time limit.** A fetch that never answers holds its place for
 * ever: 16 of them and nothing else loads. The limit frees the place
 * and says so with a `FetchTimeoutError`, which a caller can try again.
 *
 * A task is handed an `AbortSignal`; a task that ignores it still has
 * its place freed at the time limit or on cancel, but its request is
 * then left to the platform, so a task should pass the signal on.
 */
export class FetchQueue {
  readonly concurrency: number;
  readonly perHost: number;
  readonly timeoutMs: number;
  private readonly high: Task[] = [];
  private readonly normal: Task[] = [];
  private running = 0;
  /** Fetches open now, by host. */
  private readonly hosts = new Map<string, number>();

  constructor(options: FetchQueueOptions = {}) {
    const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
    this.concurrency = Number.isFinite(concurrency) && concurrency >= 1 ? Math.floor(concurrency) : DEFAULT_CONCURRENCY;
    const perHost = options.perHost ?? DEFAULT_PER_HOST;
    this.perHost = Math.min(this.concurrency, perHost >= 1 ? Math.floor(perHost) : DEFAULT_PER_HOST);
    const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.timeoutMs = timeout > 0 ? timeout : Infinity;
  }

  /** Fetches open now. Never more than `concurrency`. */
  get active(): number {
    return this.running;
  }

  /** Fetches waiting for a place. */
  get waiting(): number {
    return this.high.length + this.normal.length;
  }

  add<T>(run: (signal: AbortSignal) => Promise<T>, options: FetchTaskOptions = {}): QueuedFetch<T> {
    let resolve!: (value: unknown) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((done, fail) => {
      resolve = done as (value: unknown) => void;
      reject = fail;
    });
    const task: Task = {
      run,
      label: options.label ?? 'a resource',
      host: options.host ?? '',
      resolve,
      reject,
      priority: options.priority ?? 'normal',
      state: 'waiting',
      controller: null,
      timer: null
    };
    this.lane(task.priority).push(task);
    this.pump();
    return {
      promise,
      cancel: () => this.cancel(task),
      setPriority: priority => {
        if (task.state !== 'waiting' || task.priority === priority) {
          return;
        }
        remove(this.lane(task.priority), task);
        task.priority = priority;
        this.lane(priority).push(task);
      }
    };
  }

  private lane(priority: FetchPriority): Task[] {
    return priority === 'high' ? this.high : this.normal;
  }

  private cancel(task: Task): void {
    if (task.state === 'done') {
      return;
    }
    const error = abortError(`Fetching '${task.label}' was cancelled.`);
    if (task.state === 'waiting') {
      remove(this.lane(task.priority), task);
      task.state = 'done';
      task.reject(error);
      return;
    }
    task.controller?.abort(error);
    this.finish(task, () => task.reject(error));
  }

  private pump(): void {
    while (this.running < this.concurrency) {
      const task = this.next(this.high) ?? this.next(this.normal);
      if (task === undefined) {
        return;
      }
      this.start(task);
    }
  }

  /** Takes the first task in a lane whose host has room, if any. */
  private next(lane: Task[]): Task | undefined {
    const index = lane.findIndex(task => task.host === '' || (this.hosts.get(task.host) ?? 0) < this.perHost);
    return index === -1 ? undefined : lane.splice(index, 1)[0];
  }

  private start(task: Task): void {
    task.state = 'running';
    this.running++;
    if (task.host !== '') {
      this.hosts.set(task.host, (this.hosts.get(task.host) ?? 0) + 1);
    }
    const controller = new AbortController();
    task.controller = controller;
    if (this.timeoutMs !== Infinity) {
      task.timer = setTimeout(() => {
        const error = new FetchTimeoutError(task.label, this.timeoutMs);
        controller.abort(error);
        this.finish(task, () => task.reject(error));
      }, this.timeoutMs);
    }
    let started: Promise<unknown>;
    try {
      started = task.run(controller.signal);
    } catch (error) {
      started = Promise.reject(error);
    }
    started.then(
      value => this.finish(task, () => task.resolve(value)),
      (error: unknown) => this.finish(task, () => task.reject(error))
    );
  }

  /** Settles a running task once, frees its place and starts the next. */
  private finish(task: Task, settle: () => void): void {
    if (task.state !== 'running') {
      return;
    }
    task.state = 'done';
    if (task.timer !== null) {
      clearTimeout(task.timer);
      task.timer = null;
    }
    task.controller = null;
    this.running--;
    if (task.host !== '') {
      const open = (this.hosts.get(task.host) ?? 1) - 1;
      if (open > 0) {
        this.hosts.set(task.host, open);
      } else {
        this.hosts.delete(task.host);
      }
    }
    settle();
    this.pump();
  }
}

let shared: FetchQueue | null = null;

/**
 * The queue this thread's default resolvers share, so pictures and SVG
 * files together hold no more than its concurrency open. Built on first
 * use.
 */
export function sharedFetchQueue(): FetchQueue {
  shared ??= new FetchQueue();
  return shared;
}

/**
 * Whether a url is read in place rather than requested: a `data:` url
 * carries its bytes and a `blob:` one names bytes this page holds. Such
 * a fetch opens no request, so it takes no place in a queue and never
 * waits behind pictures from a stalled server.
 */
export function isInPlaceSource(source: string): boolean {
  return /^(data|blob):/i.test(source);
}

/**
 * The host a url goes to, as `perHost` counts it: a relative url is the
 * page's (or the worker's) own host. Empty for one that does not parse.
 */
export function hostOf(source: string): string {
  try {
    const base = (globalThis as { location?: { href?: string } }).location?.href;
    return new URL(source, base).host;
  } catch {
    return '';
  }
}

function remove(lane: Task[], task: Task): void {
  const index = lane.indexOf(task);
  if (index !== -1) {
    lane.splice(index, 1);
  }
}

function abortError(message: string): Error {
  if (typeof DOMException === 'function') {
    return new DOMException(message, 'AbortError');
  }
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}
