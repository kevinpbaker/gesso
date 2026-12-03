/** The operating system a screen is drawn for. `other` is anything this does not name. */
export type UiOperatingSystem = 'ios' | 'android' | 'macos' | 'windows' | 'linux' | 'other';

/** The kind of device a screen is drawn for, by the size of thing a person holds or sits at. */
export type UiFormFactor = 'phone' | 'tablet' | 'desktop';

/**
 * The web browser a screen is drawn in, by its maker: Chrome on an
 * iPhone is `chrome`, though it draws with Safari's engine, because what
 * differs is the browser's own toolbar and menus. `other` is a browser
 * this does not name, an app's web view among them.
 */
export type UiBrowser = 'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'other';

/**
 * The device a subtree is drawn for: which operating system, whether
 * it is a phone, a tablet or a desktop, and, in a web browser, which.
 *
 * The value behind `UiEnvironmentKeys.device`. It is a fact about the
 * device rather than about the room a layout has, and the two do not go
 * together: an iPad in split view is a tablet a phone's width wide, and
 * a phone turned on its side is a phone wider than many tablets. A
 * layout follows the room (`Responsive`, `UiEnvironmentKeys.viewportSize`);
 * what this is for is the rest: an install prompt that points at Safari's
 * Share button on an iPhone and at the menu on Android, a sheet a
 * tablet shows as a popover, a key labelled ⌘ or Ctrl. The browser is
 * for what its own toolbar changes: Share is at the bottom in Safari on
 * an iPhone and at the end of the address bar in Chrome there.
 *
 * What the person points with is not here. That is
 * `UiEnvironmentKeys.pointer`, already in the environment and already
 * what a theme turns for (`withPointer`): a phone frame says
 * `pointer="coarse"` as well as providing a device.
 *
 * With nothing provided it is read from the platform the code runs on
 * (`platformDevice`). A host that draws a screen for another device,
 * as a design tool's iPhone frame does, provides one for the frame's
 * subtree: `provide={[provided(UiEnvironmentKeys.device, { os: 'ios', formFactor: 'phone' })]}`.
 */
export interface UiDevice {
  readonly os: UiOperatingSystem;
  readonly formFactor: UiFormFactor;
  /** The web browser, when there is one: absent in a native app, under Node, and wherever a host does not say. */
  readonly browser?: UiBrowser;
}

export function devicesEqual(a: UiDevice, b: UiDevice): boolean {
  return a.os === b.os && a.formFactor === b.formFactor && a.browser === b.browser;
}

/**
 * The browser a user-agent string names, or none for an empty one.
 *
 * Every browser on an iPhone draws with Safari's engine and most say
 * `Safari` too, and Edge, Samsung Internet and Opera say `Chrome`, so
 * the browsers that borrow another's name are read first.
 */
export function browserFromUserAgent(userAgent: string): UiBrowser | undefined {
  if (userAgent === '') {
    return undefined;
  }
  if (/EdgiOS|EdgA\/|Edg\//.test(userAgent)) {
    return 'edge';
  }
  if (/SamsungBrowser/.test(userAgent)) {
    return 'samsung';
  }
  if (/OPR\/|OPiOS|OPT\/|YaBrowser|UCBrowser|; wv\)|FBAN|FBAV|Instagram/.test(userAgent)) {
    return 'other';
  }
  if (/FxiOS|Firefox\//.test(userAgent)) {
    return 'firefox';
  }
  if (/CriOS|Chrome\/|Chromium\//.test(userAgent)) {
    return 'chrome';
  }
  if (/Safari\//.test(userAgent)) {
    return 'safari';
  }
  return 'other';
}

/** What a browser says about itself, as much of it as this reads. */
export interface UiUserAgentHints {
  /** `navigator.userAgent`. */
  readonly userAgent?: string;
  /** `navigator.maxTouchPoints`: absent in a worker, where `WorkerNavigator` has none. */
  readonly maxTouchPoints?: number;
  /** `navigator.userAgentData`, where the browser has it (Chromium): its `platform` and `mobile`. */
  readonly platform?: string;
  readonly mobile?: boolean;
}

/**
 * The device a user agent describes.
 *
 * The user-agent string first, because every browser sends one and in
 * a worker too, then the client hints where the string is silent. An
 * iPad's Safari asks for desktop sites and so calls itself a Mac; the
 * one thing that tells the two apart is touch points, which a page can
 * read and a worker cannot, so an iPad read from inside a worker is
 * reported as a Mac. A host that knows better provides the device.
 * The browser is read from the string alone (`browserFromUserAgent`).
 */
export function deviceFromUserAgent(hints: UiUserAgentHints): UiDevice {
  const device = systemFromUserAgent(hints);
  const browser = browserFromUserAgent(hints.userAgent ?? '');
  return browser === undefined ? device : { ...device, browser };
}

/** The operating system and form factor a user agent describes. */
function systemFromUserAgent(hints: UiUserAgentHints): UiDevice {
  const ua = hints.userAgent ?? '';
  if (/iPhone|iPod/.test(ua)) {
    return { os: 'ios', formFactor: 'phone' };
  }
  if (/iPad/.test(ua)) {
    return { os: 'ios', formFactor: 'tablet' };
  }
  if (/Android/.test(ua)) {
    // Android's convention: a phone's browser says `Mobile`, a tablet's does not.
    return { os: 'android', formFactor: /Mobile/.test(ua) || hints.mobile === true ? 'phone' : 'tablet' };
  }
  if (/Macintosh|Mac OS X/.test(ua)) {
    return (hints.maxTouchPoints ?? 0) > 1
      ? { os: 'ios', formFactor: 'tablet' }
      : { os: 'macos', formFactor: 'desktop' };
  }
  if (/Windows/.test(ua)) {
    return { os: 'windows', formFactor: 'desktop' };
  }
  if (/CrOS/.test(ua)) {
    return { os: 'other', formFactor: 'desktop' };
  }
  if (/Linux|X11/.test(ua)) {
    return { os: 'linux', formFactor: 'desktop' };
  }
  return fromPlatformName(hints.platform, hints.mobile);
}

/** A client-hints or Node platform name, for a user agent that names none of the above. */
function fromPlatformName(platform: string | undefined, mobile: boolean | undefined): UiDevice {
  const name = (platform ?? '').toLowerCase();
  const formFactor: UiFormFactor = mobile === true ? 'phone' : 'desktop';
  if (name === 'ios') {
    return { os: 'ios', formFactor: mobile === false ? 'tablet' : 'phone' };
  }
  if (name === 'android') {
    return { os: 'android', formFactor: mobile === false ? 'tablet' : 'phone' };
  }
  if (name === 'macos' || name === 'darwin') {
    return { os: 'macos', formFactor };
  }
  if (name === 'windows' || name === 'win32') {
    return { os: 'windows', formFactor };
  }
  if (name === 'linux') {
    return { os: 'linux', formFactor };
  }
  return { os: 'other', formFactor };
}

/**
 * The device this code is running on, as far as it can tell: the
 * browser's user agent on the main thread or in a worker, and the
 * operating system under Node, where there is no browser to ask.
 */
export function platformDevice(): UiDevice {
  const scope = globalThis as {
    navigator?: {
      userAgent?: string;
      maxTouchPoints?: number;
      userAgentData?: { platform?: string; mobile?: boolean };
    };
    process?: { platform?: string; versions?: { node?: string } };
  };
  if (scope.process?.versions?.node !== undefined) {
    return fromPlatformName(scope.process.platform, false);
  }
  const navigator = scope.navigator;
  return deviceFromUserAgent({
    userAgent: navigator?.userAgent,
    maxTouchPoints: navigator?.maxTouchPoints,
    platform: navigator?.userAgentData?.platform,
    mobile: navigator?.userAgentData?.mobile
  });
}
