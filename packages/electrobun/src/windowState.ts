import { BehaviorSubject, type Observable } from 'rxjs';

/** What a window's page may need to know about the window around it, to draw its title bar. */
export interface DesktopWindowState {
  /** The system it is on, or '' where the page has not heard, as in a browser tab. */
  readonly platform: 'macos' | 'windows' | 'linux' | '';
  readonly maximized: boolean;
  readonly fullScreen: boolean;
  /** Whether it is the window the person is using. */
  readonly focused: boolean;
}

/** What is used of Electrobun's `BrowserWindow` for a title bar drawn by its page. */
export interface FramedWindow {
  minimize(): unknown;
  maximize(): unknown;
  unmaximize(): unknown;
  isMaximized(): boolean;
  isFullScreen(): boolean;
  on(name: string, handler: (event: unknown) => void): unknown;
}

/** Long enough for a window manager to have said that a window is maximized, which on X11 comes after its new size. */
const SETTLE_MS = 150;

/** A window's state. It exists before the window does, which its channels need; `follow` is given the window. */
export function windowState(
  platform: string = (globalThis as { process?: { platform?: string } }).process?.platform ?? ''
): { readonly state: Observable<DesktopWindowState>; follow(window: FramedWindow): void; stop(): void } {
  const state = new BehaviorSubject<DesktopWindowState>({
    platform: platform === 'darwin' ? 'macos' : platform === 'win32' ? 'windows' : platform === 'linux' ? 'linux' : '',
    maximized: false,
    fullScreen: false,
    focused: true
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const change = (next: Partial<DesktopWindowState>): void => {
    const now = { ...state.value, ...next };
    if (
      now.maximized !== state.value.maximized ||
      now.fullScreen !== state.value.fullScreen ||
      now.focused !== state.value.focused
    ) {
      state.next(now);
    }
  };
  return {
    state,
    follow(window) {
      const read = (): void => change({ maximized: window.isMaximized(), fullScreen: window.isFullScreen() });
      const settle = (): void => {
        clearTimeout(timer);
        // A window on its way out has nobody to ask.
        if (!stopped) timer = setTimeout(read, SETTLE_MS);
      };
      // Once it has held still: a drag of its edge is a resize for every step.
      window.on('resize', settle);
      window.on('focus', () => change({ focused: true }));
      window.on('blur', () => change({ focused: false }));
      settle();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      state.complete();
    }
  };
}
