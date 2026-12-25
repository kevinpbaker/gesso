import { describe, expect, it } from 'vitest';

import { showsWebGlLate } from './showsWebGlLate';

describe('showsWebGlLate', () => {
  it('is WebKit on Linux', () => {
    expect(
      showsWebGlLate(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
      )
    ).toBe(true);
  });

  it('is no other browser', () => {
    for (const agent of [
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
      'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0',
      ''
    ]) {
      expect(showsWebGlLate(agent)).toBe(false);
    }
  });
});
