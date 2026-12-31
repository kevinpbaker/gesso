import { describe, expect, it } from 'vitest';

import { nativeScrolls } from './nativeScrolls';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';

describe('nativeScrolls', () => {
  it('is WebKit on a Mac: Safari, and a web view in an app', () => {
    expect(nativeScrolls(`${MAC} Version/18.5 Safari/605.1.15`, 0)).toBe(true);
    expect(nativeScrolls(MAC, 0)).toBe(true);
  });

  it('is no Chromium, no other system, and nothing with touch', () => {
    expect(nativeScrolls(`${MAC} Chrome/140.0.0.0 Safari/537.36`, 0)).toBe(false);
    expect(nativeScrolls('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 Safari/605.1.15', 0)).toBe(false);
    expect(nativeScrolls('Mozilla/5.0 (Macintosh; rv:140.0) Gecko/20100101 Firefox/140.0', 0)).toBe(false);
    // An iPad says it is a Mac.
    expect(nativeScrolls(`${MAC} Version/18.5 Safari/605.1.15`, 5)).toBe(false);
    expect(nativeScrolls('', 0)).toBe(false);
  });
});
