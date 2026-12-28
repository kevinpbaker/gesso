export interface Paragraph {
  readonly name: string;
  readonly text: string;
  readonly width: number;
  readonly height: number;
  readonly tabSize?: number;
  readonly hyphens?: 'none' | 'manual';
  readonly textAlign?: 'left' | 'center';
}

/** Text with tabs and soft hyphens, drawn by Gesso (`TextLayout.tsx`) and by the browser (`textlayout.pw.ts`). */
export const PARAGRAPHS: readonly Paragraph[] = [
  {
    name: 'columns at the tab stops',
    text: 'Mug\t$18.00\t12\nFog bowl\t$64.00\t3\nMoss planter\t$112.00\t40',
    width: 420,
    height: 72
  },
  {
    name: 'stops 20 spaces apart, one passed by',
    text: '\tMug\t$18.00\nMoss planter\t$64.00',
    width: 420,
    height: 48,
    tabSize: 20
  },
  {
    name: 'words broken at their soft hyphens',
    text: 'Unsere Stein\u00adzeug\u00adschalen sind spül\u00adma\u00adschi\u00adnen\u00adfest.',
    width: 120,
    height: 96
  },
  {
    name: 'broken words in the middle',
    text: 'Temperatur\u00adschwankungen vermeiden',
    width: 110,
    height: 96,
    textAlign: 'center'
  },
  {
    name: 'soft hyphens that break nothing',
    text: 'Eine Stein\u00adzeug\u00adschale',
    width: 110,
    height: 72,
    hyphens: 'none'
  }
];
