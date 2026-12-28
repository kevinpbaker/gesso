import { beforeEach, describe, expect, it } from 'vitest';
import { map } from 'rxjs';

import { Box, Column, Text, type UiNode, UiNodeType } from 'gesso-core';
import { createComponent } from '../createComponent';
import type { ComponentContext, Inputs } from '../FunctionComponent';
import { route, to, type OutletProps } from '../router/RouteDefinition';
import { RouterOutlet } from '../router/RouterOutlet';
import { RouterService } from '../router/RouterService';
import type { ShellRequest } from './ShellService';
import { mountRuntime } from './RuntimeTestUtils';
import { createShellHistory, type HistoryWindow } from './shellHistory';

/**
 * Routing end to end: the outlet, the nesting, and the one thing that
 * crosses to the shell.
 *
 * `RouterService.spec` proves the resolution and the guards on their
 * own. This drives the whole path a real app takes — a tree with a
 * `RouterOutlet` in it, mounted on a runtime, navigated by a component
 * — and asserts what the person would see and what the shell would be
 * told.
 */

/** How many times each screen's body ran, i.e. how often it mounted. */
const renders: Record<string, number> = {};

function count(name: string): void {
  renders[name] = (renders[name] ?? 0) + 1;
}

let signedIn = false;

function HomeScreen(): ReturnType<typeof Text> {
  count('home');
  return Text({ text: 'Home' });
}

/**
 * A layout: it renders its own chrome and places whatever route is
 * below it. Nothing about it knows which route that is.
 */
function MailLayout(inputs: Inputs<OutletProps>): ReturnType<typeof Column> {
  count('layout');
  return Column(Text({ text: 'Mail' }), Box({}, inputs.outlet));
}

function MailItemScreen(_inputs: Inputs<OutletProps>, ctx: ComponentContext): ReturnType<typeof Text> {
  count('item');
  const router = ctx.inject(RouterService);
  return Text({ text: router.observeParams(MailItem).pipe(map(params => `Message ${params?.id ?? '-'}`)) });
}

function SignInScreen(): ReturnType<typeof Text> {
  count('signIn');
  return Text({ text: 'Sign in' });
}

function SettingsScreen(): ReturnType<typeof Text> {
  count('settings');
  return Text({ text: 'Settings' });
}

function MissingScreen(): ReturnType<typeof Text> {
  count('missing');
  return Text({ text: 'Not found' });
}

const Home = route({ path: '/', component: HomeScreen });
const Mail = route({ path: '/mail', component: MailLayout });
const MailItem = route({ path: '/mail/:id', component: MailItemScreen, parent: Mail });
const SignIn = route({ path: '/sign-in', component: SignInScreen });
const Settings = route({
  path: '/settings',
  component: SettingsScreen,
  guard: () => (signedIn ? true : to(SignIn))
});
const Missing = route({ path: '/missing', component: MissingScreen });

const ROUTES = { routes: [Home, Mail, MailItem, SignIn, Settings], notFound: Missing };

/** The app root: chrome of its own, with one outlet inside it. */
function AppRoot(): ReturnType<typeof Column> {
  return Column(Text({ text: 'App' }), createComponent(RouterOutlet));
}

function mount(url?: string) {
  const requests: ShellRequest[] = [];
  const mounted = mountRuntime(createComponent(AppRoot), { routes: ROUTES, ...(url === undefined ? {} : { url }) });
  mounted.runtime.onShellRequest(request => requests.push(request));
  const router = mounted.runtime.services.get(RouterService);
  return { ...mounted, requests, router };
}

/** Every text in the tree, in document order. */
function texts(node: UiNode): string[] {
  const found: string[] = [];
  const walk = (current: UiNode): void => {
    if (current.type === UiNodeType.Text) {
      const text = current.getProperty<string>('text');
      if (text !== undefined) {
        found.push(text);
      }
    }
    for (let child = current.firstChild; child !== null; child = child.nextSibling) {
      walk(child);
    }
  };
  walk(node);
  return found;
}

describe('GessoRuntime routing', () => {
  beforeEach(() => {
    for (const key of Object.keys(renders)) {
      delete renders[key];
    }
    signedIn = false;
  });

  it('renders the route the url names, and swaps it on navigation', () => {
    const { runtime, router, frame } = mount();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Home']);

    router.go(MailItem, { id: '7' });
    frame();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Mail', 'Message 7']);
  });

  it('mounts a layout once and keeps it while its children change', () => {
    const { router, frame, runtime } = mount();
    router.go(MailItem, { id: '1' });
    frame();
    expect(renders.layout).toBe(1);
    expect(renders.item).toBe(1);

    // Same chain, different param: nothing is rebuilt, and the screen
    // follows the param through its own observable.
    router.go(MailItem, { id: '2' });
    frame();
    expect(renders.layout).toBe(1);
    expect(renders.item).toBe(1);
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Mail', 'Message 2']);
  });

  it('renders a layout with nothing in its outlet when no child matches', () => {
    const { router, frame, runtime } = mount();
    router.navigate('/mail');
    frame();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Mail']);
    expect(renders.item).toBeUndefined();
  });

  it('unmounts the layout when the route leaves its branch', () => {
    const { router, frame, runtime } = mount();
    router.go(MailItem, { id: '1' });
    frame();
    router.navigate('/sign-in');
    frame();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Sign in']);

    router.go(MailItem, { id: '1' });
    frame();
    expect(renders.layout).toBe(2);
  });

  it('shows the notFound route for a url nothing matches', () => {
    const { router, frame, runtime } = mount();
    router.navigate('/nowhere');
    frame();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Not found']);
  });

  it('asks the shell to push what it navigated to', () => {
    const { router, requests } = mount();
    router.go(MailItem, { id: '3' });
    expect(requests).toEqual([{ type: 'history', action: 'push', url: '/mail/3' }]);
  });

  it('renders the url the shell reports, without pushing it back', () => {
    const { runtime, requests, frame } = mount();
    runtime.setUrl('/mail/9');
    frame();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Mail', 'Message 9']);
    expect(requests).toEqual([]);
  });

  /**
   * An app opened at a deep link. Before `url` was an option the tree
   * was built on `/` in the constructor and moved when the shell's
   * `setUrl` arrived — by which time the home screen had mounted and
   * run whatever it does on mount, for an address nobody opened.
   */
  it('starts at the url it is given, without ever building the root route', () => {
    const { runtime, requests } = mount('/mail/9');
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Mail', 'Message 9']);
    expect(renders.home).toBeUndefined();
    expect(requests).toEqual([]);
  });

  it('guards the url it starts at, and tells the shell where it went', () => {
    const { runtime, requests } = mount('/settings');
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Sign in']);
    expect(renders.settings).toBeUndefined();
    expect(renders.home).toBeUndefined();
    // Redirected in the constructor, before anyone was listening, and
    // handed over when somebody was.
    expect(requests).toEqual([{ type: 'history', action: 'replace', url: '/sign-in' }]);
  });

  it('redirects a guarded url, and replaces rather than pushes it', () => {
    const { runtime, requests, frame } = mount();
    runtime.setUrl('/settings');
    frame();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Sign in']);
    expect(renders.settings).toBeUndefined();
    expect(requests).toEqual([{ type: 'history', action: 'replace', url: '/sign-in' }]);
  });

  it('lets the same url through once the guard is satisfied', () => {
    const { runtime, frame } = mount();
    signedIn = true;
    runtime.setUrl('/settings');
    frame();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Settings']);
  });

  it('hands back and forward to the shell rather than keeping a stack', () => {
    const { router, requests } = mount();
    router.back();
    router.forward();
    expect(requests).toEqual([
      { type: 'history', action: 'back' },
      { type: 'history', action: 'forward' }
    ]);
  });
});

describe('GessoRuntime route titles', () => {
  const Inbox = route({ path: '/', component: HomeScreen, title: 'Inbox' });
  const Thread = route({ path: '/thread', component: MailLayout, title: 'Threads' });
  const Message = route({
    path: '/thread/:id',
    component: MailItemScreen,
    parent: Thread,
    title: ({ params }) => `Message ${params.id}`
  });
  const Untitled = route({ path: '/thread/:id/raw', component: SettingsScreen, parent: Thread });
  const TITLED = { routes: [Inbox, Thread, Message, Untitled] };

  function titles(requests: readonly ShellRequest[]): string[] {
    return requests.flatMap(request => (request.type === 'title' ? [request.title] : []));
  }

  it("names the page after the deepest route with a title, including the first screen's", () => {
    const requests: ShellRequest[] = [];
    const mounted = mountRuntime(createComponent(AppRoot), { routes: TITLED, url: '/thread/7' });
    mounted.runtime.onShellRequest(request => requests.push(request));
    const router = mounted.runtime.services.get(RouterService);

    router.navigate('/');
    // A child with no title of its own takes its layout's.
    router.navigate('/thread/8/raw');

    expect(titles(requests)).toEqual(['Message 7', 'Inbox', 'Threads']);
  });
});

describe('GessoRuntime at an address with a stray %', () => {
  it('starts an app that has no routes', () => {
    const mounted = mountRuntime(createComponent(HomeScreen), { url: '/?utm=50%off' });
    expect(texts(mounted.runtime.debugRoot())).toEqual(['Home']);
    expect(mounted.runtime.services.get(RouterService).url.value).toBe('/?utm=50%25off');
  });

  it.each([
    ['/?utm=50%off', ['App', 'Home']],
    ['/mail/50%', ['App', 'Mail', 'Message 50%']],
    ['/50%/nowhere', ['App', 'Not found']]
  ])('shows the screen %s names', (url, shown) => {
    const { runtime } = mountRuntime(createComponent(AppRoot), { routes: ROUTES, url });
    expect(texts(runtime.debugRoot())).toEqual(shown);
  });

  it('starts from the page: the path, and a fragment the app keeps its url in', () => {
    const page = (location: { pathname: string; search: string; hash: string }): HistoryWindow => ({
      location,
      history: { pushState() {}, replaceState() {}, back() {}, forward() {} },
      addEventListener() {},
      removeEventListener() {}
    });
    const inPath = createShellHistory({}, page({ pathname: '/mail/5%', search: '?q=%', hash: '#%' }));
    const inHash = createShellHistory({ mode: 'hash' }, page({ pathname: '/', search: '?q=%', hash: '#/mail/5%?q=%' }));
    for (const history of [inPath, inHash]) {
      const { runtime } = mountRuntime(createComponent(AppRoot), { routes: ROUTES, url: history.url });
      expect(texts(runtime.debugRoot())).toEqual(['App', 'Mail', 'Message 5%']);
      expect(runtime.services.get(RouterService).match.value!.query).toEqual({ q: '%' });
    }
  });

  it('follows a link, a typed address and a guard that carries one', () => {
    const { runtime, router, frame, requests } = mount();
    router.navigate('/mail/50%?utm=5%');
    frame();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Mail', 'Message 50%']);
    runtime.setUrl('/mail/60%');
    frame();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Mail', 'Message 60%']);
    runtime.setUrl('/settings?utm=5%');
    frame();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Sign in']);
    expect(requests).toEqual([
      { type: 'history', action: 'push', url: '/mail/50%?utm=5%25' },
      { type: 'history', action: 'replace', url: '/sign-in' }
    ]);
  });

  it('goes to a search for half an emoji, as cutting a text to a length leaves', () => {
    const { runtime, router, frame } = mount();
    router.go(Home, { query: { q: 'ok \u{1F600}'.slice(0, 4) } });
    frame();
    expect(texts(runtime.debugRoot())).toEqual(['App', 'Home']);
    expect(router.url.value).toBe('/?q=ok%20%EF%BF%BD');
  });
});
