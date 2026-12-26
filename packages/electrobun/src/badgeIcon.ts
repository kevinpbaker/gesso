/** The digits and the plus, five wide and seven high. */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  0: [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  1: ['  #  ', ' ##  ', '# #  ', '  #  ', '  #  ', '  #  ', '#####'],
  2: [' ### ', '#   #', '    #', '  ## ', ' #   ', '#    ', '#####'],
  3: [' ### ', '#   #', '    #', '  ## ', '    #', '#   #', ' ### '],
  4: ['   # ', '  ## ', ' # # ', '#  # ', '#####', '   # ', '   # '],
  5: ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
  6: ['  ## ', ' #   ', '#    ', '#### ', '#   #', '#   #', ' ### '],
  7: ['#####', '    #', '   # ', '   # ', '  #  ', '  #  ', '  #  '],
  8: [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '],
  9: [' ### ', '#   #', '#   #', ' ####', '    #', '   # ', ' ##  '],
  '+': ['     ', '  #  ', '  #  ', '#####', '  #  ', '  #  ', '     ']
};
const GLYPH_WIDTH = 5;
const GLYPH_HEIGHT = 7;
/** Samples along each side of a pixel. */
const FINE = 4;
const RED = [196, 43, 28] as const;

/** What a count is written as: past 99 there is no room to say how far. */
export function badgeText(count: number): string {
  return count > 99 ? '99+' : String(count);
}

/**
 * A count in white on a red disc, `size` pixels square, as RGBA.
 *
 * Drawn here because there is nowhere else to: the main process has no
 * canvas, and the pages that do may not be there.
 */
export function drawBadge(count: number, size: number): Uint8Array {
  const letters = [...badgeText(count)].map(letter => GLYPHS[letter]!);
  const columns = letters.length * (GLYPH_WIDTH + 1) - 1;
  // As tall as leaves the disc some red above and below, and no wider than it is there.
  const cell = Math.min((size * 0.56) / GLYPH_HEIGHT, (size * 0.8) / columns);
  const left = (size - columns * cell) / 2;
  const top = (size - GLYPH_HEIGHT * cell) / 2;
  const radius = size / 2;

  const inked = (x: number, y: number): boolean => {
    const column = Math.floor((x - left) / cell);
    const row = Math.floor((y - top) / cell);
    if (column < 0 || column >= columns || row < 0 || row >= GLYPH_HEIGHT) return false;
    return letters[Math.floor(column / (GLYPH_WIDTH + 1))]![row]![column % (GLYPH_WIDTH + 1)] === '#';
  };

  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inside = 0;
      let ink = 0;
      for (let sample = 0; sample < FINE * FINE; sample++) {
        const atX = x + ((sample % FINE) + 0.5) / FINE;
        const atY = y + (Math.floor(sample / FINE) + 0.5) / FINE;
        if (Math.hypot(atX - radius, atY - radius) > radius) continue;
        inside++;
        if (inked(atX, atY)) ink++;
      }
      if (inside === 0) continue;
      const at = (y * size + x) * 4;
      RED.forEach((channel, i) => (rgba[at + i] = Math.round(channel + ((255 - channel) * ink) / inside)));
      rgba[at + 3] = Math.round((inside * 255) / (FINE * FINE));
    }
  }
  return rgba;
}
