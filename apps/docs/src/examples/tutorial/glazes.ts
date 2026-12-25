// src/glazes.ts
import { defineChannel } from 'gesso-framework';

export const RESULTS = ['Untested', 'Keep', 'Drop'] as const;
export type Result = (typeof RESULTS)[number];

/** One glaze the studio has tried, or means to. */
export interface Glaze {
  readonly id: string;
  readonly name: string;
  /** The kiln's top temperature, in °C. */
  readonly temperature: number;
  readonly result: Result;
  readonly note: string;
}

/** The studio's glaze notes. */
export const Glazes = defineChannel('glazes', {
  view: {
    /** Every glaze, newest first. */
    list: [] as readonly Glaze[],
    /** True until the saved notes have been read. */
    opening: true,
    /** Why the notes are not being saved, or null while they are. */
    problem: null as string | null
  },
  commands: {} as {
    /** Adds a glaze to the top of the list. */
    add(glaze: Glaze): void;
    /** Changes what is written about a glaze. @param id The glaze's id. */
    change(id: string, changes: Partial<Pick<Glaze, 'temperature' | 'result' | 'note'>>): void;
    /** Deletes a glaze for good. @param id The glaze's id. @destructive @confirm */
    remove(id: string): void;
  }
});
