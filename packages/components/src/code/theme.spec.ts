import { describe, expect, it } from 'vitest';
import { contrastRatio, darkTheme, lightTheme, parseColor } from 'gesso-core';

import { CODE_TOKEN_KINDS } from './language';
import { codeTokens } from './theme';

describe('codeTokens', () => {
  it.each([
    ['light', lightTheme, codeTokens.defaults.light],
    ['dark', darkTheme, codeTokens.defaults.dark]
  ] as const)('reads at 4.5:1 or better on the %s theme’s own ground', (_, theme, colours) => {
    for (const kind of CODE_TOKEN_KINDS) {
      const ratio = contrastRatio(parseColor(colours[kind])!, theme.colors.controlBackground);
      expect(ratio, kind).toBeGreaterThanOrEqual(4.5);
    }
  });
});
