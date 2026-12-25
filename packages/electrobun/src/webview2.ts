import type { BunFfi, Ffi } from './awake';

/**
 * Keeps a window's page running while it is hidden or covered, on
 * Windows: what `keepRunningWhenCovered` does for WebKit on macOS.
 *
 * Electrobun's Windows windows are WebView2, which is Chromium.
 * Chromium slows a hidden page's timers to one a second, stops its
 * frames, and counts a window that another window covers as hidden
 * (`CalculateNativeWinOcclusion`). For an application an AI drives over
 * MCP that is the usual case: the person is in their AI app, this
 * window is behind it, and every tool call reaches a page that runs at
 * a crawl. Electrobun has no option for it.
 *
 * WebView2 reads its browser's arguments from the environment variable
 * `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` when the first web view's
 * environment is made, and uses them in place of the ones the
 * application gave. So the variable carries Electrobun's own
 * (`createWebView2EnvironmentOptions` in nativeWrapper.cpp, the same in
 * Electrobun 2.0.1 and 2.0.8), with Chromium's switches for a hidden
 * page added. Chromium reads only the last `--disable-features`, so
 * every feature goes in one.
 *
 * Call it before the first window is made, and pass `bun:ffi`: the
 * variable is set in the process's own environment block with
 * kernel32's `SetEnvironmentVariableW`, since Electrobun's native code
 * reads that, not Bun's copy of the environment.
 *
 *   import * as ffi from 'bun:ffi';
 *   const why = keepWebView2Running(ffi);
 *   if (why !== null) console.warn(`The window may slow down while covered: ${why}`);
 *
 * A value the person set for the variable is left as they set it.
 * The switches turn off timer throttling and backgrounding for a
 * minimized window too. Frame rate needs nothing: Chromium draws at the
 * display's own rate on Windows. Written from Mockz's, which is the
 * same; neither has been run on a Windows computer yet.
 *
 * @param ffi The `bun:ffi` module.
 * @param platform `process.platform`.
 * @param env The environment to read the person's own value from, and to note the value in.
 * @returns null once done (and on any platform but Windows, where there is nothing to do), else why it was not.
 */
export function keepWebView2Running(
  ffi: BunFfi,
  platform: string = (globalThis as { process?: { platform?: string } }).process?.platform ?? '',
  env: Record<string, string | undefined> = (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env ?? {}
): string | null {
  if (platform !== 'win32') return null;
  if (env[WEBVIEW2_ARGUMENTS_VARIABLE] !== undefined)
    return `${WEBVIEW2_ARGUMENTS_VARIABLE} is set already: left as it is.`;
  const value = webview2Arguments();
  try {
    const { dlopen, FFIType } = ffi as unknown as Ffi;
    const kernel32 = dlopen('kernel32.dll', {
      SetEnvironmentVariableW: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.bool }
    }).symbols;
    // Windows' wide strings: UTF-16, ended with a zero.
    const wide = (text: string) => {
      const units = new Uint16Array(text.length + 1);
      for (let i = 0; i < text.length; i++) units[i] = text.charCodeAt(i);
      return units;
    };
    if (kernel32.SetEnvironmentVariableW!(wide(WEBVIEW2_ARGUMENTS_VARIABLE), wide(value)) === false)
      return `SetEnvironmentVariableW refused ${WEBVIEW2_ARGUMENTS_VARIABLE}.`;
  } catch (error) {
    return `kernel32 could not be reached: ${String(error)}`;
  }
  env[WEBVIEW2_ARGUMENTS_VARIABLE] = value;
  return null;
}

/** The variable WebView2 reads its browser's arguments from. */
export const WEBVIEW2_ARGUMENTS_VARIABLE = 'WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS';

/**
 * The arguments Electrobun gives WebView2's browser process
 * (`put_AdditionalBrowserArguments` in package/src/native/win/nativeWrapper.cpp,
 * identical in 2.0.1 and 2.0.8).
 */
export const ELECTROBUN_WEBVIEW2_ARGUMENTS =
  '--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --allow-insecure-localhost --disable-web-security';

/** Chromium's switches that keep a hidden or covered page's timers and frames running. */
const KEEP_RUNNING = [
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows'
] as const;

/** Chromium's features turned off as well: a window that another covers counts as hidden. */
const FEATURES_OFF = ['CalculateNativeWinOcclusion'] as const;

/**
 * `base` with what keeps a hidden page running added: one
 * `--disable-features` with every feature in it, first, and each other
 * switch once, in the order first given.
 */
export function webview2Arguments(base: string = ELECTROBUN_WEBVIEW2_ARGUMENTS): string {
  const features: string[] = [];
  const rest: string[] = [];
  for (const each of [...base.split(/\s+/), ...KEEP_RUNNING]) {
    if (each === '') continue;
    if (each.startsWith('--disable-features=')) features.push(...each.slice('--disable-features='.length).split(','));
    else if (!rest.includes(each)) rest.push(each);
  }
  const off = [...new Set([...features, ...FEATURES_OFF].filter(feature => feature !== ''))];
  return [`--disable-features=${off.join(',')}`, ...rest].join(' ');
}
