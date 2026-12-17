import { describe, expect, it } from 'vitest';

import { slashed, wholePath } from './paths.ts';

describe('wholePath', () => {
  it('names a path from the root, which may end with a slash', () => {
    expect(wholePath('/app', 'tsconfig.json')).toBe('/app/tsconfig.json');
    expect(wholePath('/app/', './config/tsconfig.json')).toBe('/app/config/tsconfig.json');
    expect(wholePath('D:\\Designs\\Shop', 'tsconfig.json')).toBe('D:/Designs/Shop/tsconfig.json');
  });

  it('keeps a whole path, a Windows one on any drive included', () => {
    expect(wholePath('/app', '/elsewhere/tsconfig.json')).toBe('/elsewhere/tsconfig.json');
    expect(wholePath('D:/Designs/Shop', 'C:/Users/sam/.mockz/tsconfig.json')).toBe('C:/Users/sam/.mockz/tsconfig.json');
    expect(wholePath('D:/Designs/Shop', 'C:\\Users\\sam\\tsconfig.json')).toBe('C:/Users/sam/tsconfig.json');
    expect(wholePath('D:/Designs/Shop', '\\\\server\\share\\tsconfig.json')).toBe('//server/share/tsconfig.json');
  });
});

describe('slashed', () => {
  it('keeps a \\ in a name that is not a Windows path', () => {
    expect(slashed('/app/a\\b.tsx')).toBe('/app/a\\b.tsx');
    expect(slashed('src/a\\b.tsx')).toBe('src/a\\b.tsx');
  });
});
