import { dataUrl, type SvgFontFace, type VectorItem, type VectorScene } from 'gesso-core/export';

import { threadFontFaces, type FontFamilyDeclaration, type ThreadFontFace } from '../app/FontService';

/** What a drawing sets in one family: its weights and slants, and every character. */
interface FontUse {
  readonly weights: Set<number>;
  readonly slants: Set<string>;
  readonly characters: Set<number>;
}

/**
 * The faces a drawing's text is set in, with their files inside, so it
 * looks the same where they are not installed.
 *
 * Only faces the application loaded can be carried: a font of the
 * system's own (`system-ui`) has no file a page can read. Of those, only
 * the ones used, by weight, by slant and by the characters a face covers,
 * since a family from a font service comes in dozens of files.
 */
export async function fontsFor(
  scene: VectorScene,
  declared: readonly FontFamilyDeclaration[] = []
): Promise<SvgFontFace[]> {
  const uses = new Map<string, FontUse>();
  collect(scene.items, uses);
  const faces = [...threadFontFaces(), ...declared.flatMap(facesOf)];
  const wanted = faces.filter((face, index) => {
    const use = uses.get(face.family.toLowerCase());
    return use !== undefined && isUsed(face, use, faces) && faces.findIndex(other => same(face, other)) === index;
  });
  const read = await Promise.all(wanted.map(embed));
  return read.filter(face => face !== null);
}

type Face = Omit<ThreadFontFace, 'source'> & { readonly source: string | ArrayBuffer };

function facesOf(family: FontFamilyDeclaration): Face[] {
  return family.faces.map(({ source, weight, style, stretch, unicodeRange }) => ({
    family: family.faceFamily ?? family.family,
    source,
    descriptors: {
      ...(weight === undefined ? {} : { weight: String(weight) }),
      ...(style === undefined ? {} : { style }),
      ...(stretch === undefined ? {} : { stretch }),
      ...(unicodeRange === undefined ? {} : { unicodeRange })
    }
  }));
}

function same(a: Face, b: Face): boolean {
  return (
    a.family === b.family &&
    a.source === b.source &&
    a.descriptors.weight === b.descriptors.weight &&
    a.descriptors.style === b.descriptors.style
  );
}

function collect(items: readonly VectorItem[], uses: Map<string, FontUse>): void {
  for (const item of items) {
    if (item.kind === 'group') {
      collect(item.items, uses);
      collect(item.mask?.items ?? [], uses);
    } else if (item.kind === 'text') {
      for (const name of item.style.family.split(',')) {
        const family = name
          .trim()
          .replace(/^["']|["']$/g, '')
          .toLowerCase();
        let use = uses.get(family);
        if (use === undefined) {
          use = { weights: new Set(), slants: new Set(), characters: new Set() };
          uses.set(family, use);
        }
        use.weights.add(weightOf(item.style.weight));
        use.slants.add(item.style.slant);
        for (const character of item.text) {
          use.characters.add(character.codePointAt(0)!);
        }
      }
    }
  }
}

function weightOf(weight: string): number {
  return weight === 'normal' ? 400 : weight === 'bold' ? 700 : Number(weight) || 400;
}

/** Whether CSS could set any of this text in a face. One it would only fall back on counts, where no closer one is. */
function isUsed(face: Face, use: FontUse, all: readonly Face[]): boolean {
  if (!coversAny(face.descriptors.unicodeRange, use.characters)) {
    return false;
  }
  const family = all.filter(other => other.family === face.family);
  const slantOf = (other: Face): string => other.descriptors.style ?? 'normal';
  const slants = [...use.slants].map(slant => (family.some(other => slantOf(other) === slant) ? slant : slantOf(face)));
  if (!slants.includes(slantOf(face))) {
    return false;
  }
  const [low, high] = weightRange(face.descriptors.weight);
  const far = (other: Face, weight: number): number => {
    const [from, to] = weightRange(other.descriptors.weight);
    return weight < from ? from - weight : weight > to ? weight - to : 0;
  };
  return [...use.weights].some(weight => {
    const distance = weight < low ? low - weight : weight > high ? weight - high : 0;
    return family.every(other => slantOf(other) !== slantOf(face) || far(other, weight) >= distance);
  });
}

function weightRange(weight: string | undefined): readonly [number, number] {
  const parts = (weight ?? '400').trim().split(/\s+/).map(weightOf);
  return [parts[0]!, parts.at(-1)!];
}

/** Whether a `unicode-range` holds any of these characters; one left out holds them all. */
export function coversAny(range: string | undefined, characters: ReadonlySet<number>): boolean {
  if (range === undefined) {
    return true;
  }
  const spans = range.split(',').map(part => {
    const [, from = '', to] = /^\s*u\+([0-9a-f?]+)(?:-([0-9a-f]+))?\s*$/i.exec(part) ?? [];
    return [parseInt(from.replace(/\?/g, '0'), 16), parseInt(to ?? from.replace(/\?/g, 'f'), 16)] as const;
  });
  return [...characters].some(character => spans.some(([from, to]) => character >= from && character <= to));
}

/** A face with its file inside, or null where the file could not be read: the text then falls back, as CSS has it. */
async function embed(face: Face): Promise<SvgFontFace | null> {
  let bytes: Uint8Array;
  if (typeof face.source === 'string') {
    try {
      const response = await fetch(face.source);
      if (!response.ok) {
        return null;
      }
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch {
      return null;
    }
  } else {
    bytes = new Uint8Array(face.source);
  }
  const { weight, style, stretch, unicodeRange } = face.descriptors;
  return {
    family: face.family,
    src: dataUrl(fontType(bytes), bytes),
    ...(weight === undefined ? {} : { weight }),
    ...(style === undefined ? {} : { style }),
    ...(stretch === undefined ? {} : { stretch }),
    ...(unicodeRange === undefined ? {} : { unicodeRange })
  };
}

/** A font file's type, by its first four bytes. */
function fontType(bytes: Uint8Array): string {
  const tag = String.fromCharCode(...bytes.subarray(0, 4));
  return tag === 'wOF2' ? 'font/woff2' : tag === 'wOFF' ? 'font/woff' : tag === 'OTTO' ? 'font/otf' : 'font/ttf';
}
