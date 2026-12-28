import type { IslandRect } from './IslandProtocol';

/**
 * A `clip-path` showing `pieces` (rectangles that do not overlap) of an
 * element whose top-left corner is at `box`'s. One sub-path per piece,
 * all wound the same way, so the nonzero rule fills their union.
 */
export function clipPathFor(pieces: readonly IslandRect[], box: IslandRect): string {
  const paths = pieces.map(piece => {
    const x = round(piece.x - box.x);
    const y = round(piece.y - box.y);
    return `M${x} ${y}H${round(x + piece.width)}V${round(y + piece.height)}H${x}Z`;
  });
  return `path('${paths.join(' ')}')`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
