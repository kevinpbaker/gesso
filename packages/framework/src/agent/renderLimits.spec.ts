import { describe, expect, it } from 'vitest';

import { grouped } from './renderLimits';

describe('a number in a tool description', () => {
  it('is written as toLocaleString writes it, without starting the locale data', () => {
    let value = 1;
    for (let i = 0; i < 2000; i++) {
      value = (value * 48271) % 2147483647;
      const number = value % 10 ** (1 + (i % 10));
      expect(grouped(number)).toBe(number.toLocaleString('en-US'));
    }
  });

  it('is not formatted by the engine as the tools load', async () => {
    const original = Number.prototype.toLocaleString;
    let formatted = 0;
    Number.prototype.toLocaleString = function (...args) {
      formatted++;
      return original.apply(this, args as never);
    };
    try {
      await import('./ui');
    } finally {
      Number.prototype.toLocaleString = original;
    }
    expect(formatted).toBe(0);
  });
});
