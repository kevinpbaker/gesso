import { describe, expect, it } from 'vitest';

import { browserFromUserAgent, deviceFromUserAgent, devicesEqual, platformDevice } from './UiDevice';
import { UiEnvironmentKeys } from './UiEnvironmentKeys';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const IPAD_OLD =
  'Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1';
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const ANDROID_PHONE =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const ANDROID_TABLET =
  'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const CHROMEOS =
  'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1';
const IPHONE_EDGE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/126.0 Mobile/15E148 Safari/605.1.15';
const IPHONE_FIREFOX =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/130.0 Mobile/15E148 Safari/605.1.15';
const IPHONE_APP =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]';
const ANDROID_SAMSUNG =
  'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36';
const ANDROID_EDGE =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36 EdgA/126.0';
const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0';
const ANDROID_WEBVIEW =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36';
const WINDOWS_EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 Edg/126.0';
const MAC_FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:130.0) Gecko/20100101 Firefox/130.0';

describe('deviceFromUserAgent', () => {
  it('tells the phones, the tablets and the desktops apart', () => {
    expect(deviceFromUserAgent({ userAgent: IPHONE })).toEqual({ os: 'ios', formFactor: 'phone', browser: 'safari' });
    expect(deviceFromUserAgent({ userAgent: IPAD_OLD })).toEqual({
      os: 'ios',
      formFactor: 'tablet',
      browser: 'safari'
    });
    expect(deviceFromUserAgent({ userAgent: ANDROID_PHONE })).toEqual({
      os: 'android',
      formFactor: 'phone',
      browser: 'chrome'
    });
    expect(deviceFromUserAgent({ userAgent: ANDROID_TABLET })).toEqual({
      os: 'android',
      formFactor: 'tablet',
      browser: 'chrome'
    });
    expect(deviceFromUserAgent({ userAgent: MAC_SAFARI })).toEqual({
      os: 'macos',
      formFactor: 'desktop',
      browser: 'safari'
    });
    expect(deviceFromUserAgent({ userAgent: WINDOWS })).toEqual({
      os: 'windows',
      formFactor: 'desktop',
      browser: 'chrome'
    });
    expect(deviceFromUserAgent({ userAgent: LINUX })).toEqual({
      os: 'linux',
      formFactor: 'desktop',
      browser: 'chrome'
    });
    expect(deviceFromUserAgent({ userAgent: CHROMEOS })).toEqual({
      os: 'other',
      formFactor: 'desktop',
      browser: 'chrome'
    });
  });

  it('names the browser, though every one on an iPhone says Safari', () => {
    expect(deviceFromUserAgent({ userAgent: IPHONE_CHROME })).toEqual({
      os: 'ios',
      formFactor: 'phone',
      browser: 'chrome'
    });
    expect(browserFromUserAgent(IPHONE_EDGE)).toBe('edge');
    expect(browserFromUserAgent(IPHONE_FIREFOX)).toBe('firefox');
    expect(browserFromUserAgent(IPHONE_APP)).toBe('other');
    expect(browserFromUserAgent(ANDROID_SAMSUNG)).toBe('samsung');
    expect(browserFromUserAgent(ANDROID_EDGE)).toBe('edge');
    expect(browserFromUserAgent(ANDROID_WEBVIEW)).toBe('other');
    expect(deviceFromUserAgent({ userAgent: ANDROID_FIREFOX })).toEqual({
      os: 'android',
      formFactor: 'phone',
      browser: 'firefox'
    });
    expect(browserFromUserAgent(WINDOWS_EDGE)).toBe('edge');
    expect(browserFromUserAgent(MAC_FIREFOX)).toBe('firefox');
    expect(browserFromUserAgent('')).toBeUndefined();
  });

  it('takes a Mac with a touch screen for the iPad it is', () => {
    // iPadOS Safari asks for desktop sites, so its user agent is a Mac's.
    expect(deviceFromUserAgent({ userAgent: MAC_SAFARI, maxTouchPoints: 5 })).toEqual({
      os: 'ios',
      formFactor: 'tablet',
      browser: 'safari'
    });
  });

  it('falls back on client hints where the string names nothing', () => {
    expect(deviceFromUserAgent({ userAgent: '', platform: 'Android', mobile: true })).toEqual({
      os: 'android',
      formFactor: 'phone'
    });
    expect(deviceFromUserAgent({ platform: 'Windows', mobile: false })).toEqual({
      os: 'windows',
      formFactor: 'desktop'
    });
    expect(deviceFromUserAgent({})).toEqual({ os: 'other', formFactor: 'desktop' });
  });
});

describe('the device key', () => {
  it('defaults to the platform the code runs on, compared by value', () => {
    expect(UiEnvironmentKeys.device.defaultValue).toEqual(platformDevice());
    expect(devicesEqual({ os: 'ios', formFactor: 'phone' }, { os: 'ios', formFactor: 'phone' })).toBe(true);
    expect(devicesEqual({ os: 'ios', formFactor: 'phone' }, { os: 'ios', formFactor: 'tablet' })).toBe(false);
    expect(
      devicesEqual(
        { os: 'ios', formFactor: 'phone', browser: 'safari' },
        { os: 'ios', formFactor: 'phone', browser: 'chrome' }
      )
    ).toBe(false);
  });
});
