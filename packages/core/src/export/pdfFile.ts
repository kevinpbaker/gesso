/** A dictionary's entries, or any other value, already in PDF's words. */
export type PdfValue = string;

interface PdfObject {
  readonly head: PdfValue;
  /** A stream's data, made smaller once the file is put together. */
  readonly stream: Uint8Array | null;
  /** `text` is deflated as it is, `encoded` is a file format of its own already, and pixels go a row at a time. */
  readonly kind: 'text' | 'encoded' | { readonly columns: number; readonly channels: number };
}

/** Makes data smaller, in the zlib form PDF and PNG both read; null where this browser cannot. */
export type Deflate = (data: Uint8Array) => Promise<Uint8Array | null>;

/**
 * The outside of a PDF file: numbered objects, and the table that says
 * where in the file each one starts.
 */
export class PdfFile {
  private readonly objects: (PdfObject | null)[] = [];

  /** A number for an object that is not written yet, for others to point at. */
  reserve(): number {
    this.objects.push(null);
    return this.objects.length;
  }

  set(id: number, head: PdfValue): number {
    this.objects[id - 1] = { head, stream: null, kind: 'text' };
    return id;
  }

  add(head: PdfValue): number {
    return this.set(this.reserve(), head);
  }

  /** `entries` go in the stream's own dictionary. */
  addStream(entries: string, stream: string): number {
    return this.put({ head: entries, stream: latin(stream), kind: 'text' });
  }

  /** A stream in a format a PDF reads as it is, a JPEG, whose filter `entries` name. */
  addEncoded(entries: string, stream: Uint8Array): number {
    return this.put({ head: entries, stream, kind: 'encoded' });
  }

  /** Rows of pixels, `channels` bytes to each. */
  addPixels(entries: string, stream: Uint8Array, columns: number, channels: number): number {
    return this.put({ head: entries, stream, kind: { columns, channels } });
  }

  private put(object: PdfObject): number {
    this.objects.push(object);
    return this.objects.length;
  }

  async write(root: number, info: number, deflate: Deflate): Promise<Uint8Array> {
    const written = await Promise.all(
      this.objects.map(async object => {
        if (object === null || object.stream === null) {
          return { head: object?.head ?? 'null', stream: null };
        }
        const { kind } = object;
        const small =
          kind === 'encoded' ? null : await deflate(kind === 'text' ? object.stream : predicted(object.stream, kind));
        const stream = small ?? object.stream;
        const rows =
          kind === 'text' || kind === 'encoded'
            ? ''
            : ` /DecodeParms << /Predictor 15 /Colors ${kind.channels} /BitsPerComponent 8 /Columns ${kind.columns} >>`;
        const filter = small === null ? '' : ` /Filter /FlateDecode${rows}`;
        return { head: `<< ${object.head}${filter} /Length ${stream.length} >>`, stream };
      })
    );
    const parts: Uint8Array[] = [];
    let length = 0;
    const put = (part: Uint8Array): void => {
      parts.push(part);
      length += part.length;
    };
    // The second line's bytes are past ASCII, which tells a program that moves files not to treat this one as text.
    put(latin('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n'));
    const starts: number[] = [];
    written.forEach(({ head, stream }, index) => {
      starts.push(length);
      put(latin(`${index + 1} 0 obj\n${head}\n`));
      if (stream !== null) {
        put(latin('stream\n'));
        put(stream);
        put(latin('\nendstream\n'));
      }
      put(latin('endobj\n'));
    });
    const table = length;
    put(
      latin(
        `xref\n0 ${written.length + 1}\n0000000000 65535 f \n` +
          starts.map(start => `${String(start).padStart(10, '0')} 00000 n \n`).join('') +
          `trailer\n<< /Size ${written.length + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${table}\n%%EOF\n`
      )
    );
    const file = new Uint8Array(length);
    let at = 0;
    for (const part of parts) {
      file.set(part, at);
      at += part.length;
    }
    return file;
  }
}

/**
 * Rows of pixels as the difference of each from its neighbour, the way a
 * PNG keeps them, which deflates to a fraction of the pixels themselves.
 * Each row says which neighbour in a byte before it: none, the pixel to
 * the left or the one above, whichever leaves the least.
 */
export function predicted(
  data: Uint8Array,
  { columns, channels }: { readonly columns: number; readonly channels: number }
): Uint8Array {
  const row = columns * channels;
  const rows = data.length / row;
  const out = new Uint8Array(data.length + rows);
  for (let y = 0; y < rows; y++) {
    const at = y * row;
    let best = 0;
    let least = Infinity;
    for (let filter = 0; filter < 3; filter++) {
      let sum = 0;
      for (let i = 0; i < row; i++) {
        const off = (data[at + i]! - neighbour(data, at, i, row, channels, filter)) & 0xff;
        sum += off < 128 ? off : 256 - off;
      }
      if (sum < least) {
        least = sum;
        best = filter;
      }
    }
    const to = at + y;
    out[to] = best;
    for (let i = 0; i < row; i++) {
      out[to + 1 + i] = data[at + i]! - neighbour(data, at, i, row, channels, best);
    }
  }
  return out;
}

function neighbour(data: Uint8Array, at: number, i: number, row: number, channels: number, filter: number): number {
  return filter === 1 && i >= channels ? data[at + i - channels]! : filter === 2 && at > 0 ? data[at + i - row]! : 0;
}

/** One byte to a character, which is how the words of a PDF are written. */
export function latin(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i);
  }
  return bytes;
}

/** Text for a person, in the one form that holds every script. */
export function pdfText(text: string): string {
  return `<FEFF${utf16(text)}>`;
}

/** UTF-16 as hex. Half a surrogate pair is no character, and makes some readers refuse the whole file. */
export function utf16(text: string): string {
  const whole = text.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd');
  let hex = '';
  for (let i = 0; i < whole.length; i++) {
    hex += whole.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  }
  return hex;
}

/** The browser's own compressor. `deflate` is the zlib form of it, which is what PDF asks for. */
export async function deflateHere(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') {
    return null;
  }
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
