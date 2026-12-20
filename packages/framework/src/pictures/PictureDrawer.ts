import type { UiChild } from 'gesso-core';

import { createComponent } from '../createComponent';
import { FontService, type FontFamilyDeclaration } from '../app/FontService';
import { renderFrame } from '../app/renderFrame';
import type { PictureRegistry } from './definePictures';
import type { PictureToRenderMessage, RenderToPictureMessage } from './PictureProtocol';

type Draw = Extract<RenderToPictureMessage, { type: 'draw' }>;

/**
 * Draws pictures one at a time, the one asked for with the lowest
 * priority first, and drops one cancelled before its turn. A picture
 * worker runs one (`pictureRoot`), and so does a render worker with no
 * picture worker (`PictureService`), between its other tasks.
 */
export class PictureDrawer {
  private readonly waiting = new Map<number, Draw>();
  private readonly declared = new Set<string>();
  private readonly fontService = new FontService();
  private drawing = false;
  private disposed = false;

  constructor(
    private readonly pictures: PictureRegistry,
    private readonly send: (message: PictureToRenderMessage, transfer?: Transferable[]) => void
  ) {}

  receive(message: RenderToPictureMessage): void {
    if (message.type === 'fonts') {
      this.declare(message.fonts);
    } else if (message.type === 'draw') {
      this.waiting.set(message.id, message);
      void this.pump();
    } else {
      this.waiting.delete(message.id);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.waiting.clear();
    this.fontService.dispose();
  }

  private declare(fonts: readonly FontFamilyDeclaration[]): void {
    const fresh = fonts.filter(family => !this.declared.has(family.family));
    for (const family of fresh) {
      this.declared.add(family.family);
    }
    if (fresh.length > 0) {
      this.fontService.declare(fresh);
    }
  }

  /** The next to draw: the lowest priority, then the one asked for first. */
  private next(): Draw | undefined {
    let best: Draw | undefined;
    for (const draw of this.waiting.values()) {
      if (best === undefined || draw.priority < best.priority) {
        best = draw;
      }
    }
    return best;
  }

  private async pump(): Promise<void> {
    if (this.drawing) {
      return;
    }
    this.drawing = true;
    try {
      for (let draw = this.next(); draw !== undefined && !this.disposed; draw = this.next()) {
        this.waiting.delete(draw.id);
        await this.draw(draw);
        // A picture to a task: on a render worker drawing its own, input and frames go between them.
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    } finally {
      this.drawing = false;
    }
  }

  private async draw(draw: Draw): Promise<void> {
    const picture = this.pictures[draw.name];
    if (picture === undefined) {
      this.send({ type: 'failed', id: draw.id, message: `no picture is registered as '${draw.name}'` });
      return;
    }
    try {
      const frame = await renderFrame(createComponent(picture, draw.inputs) as UiChild, {
        width: draw.width,
        height: draw.height,
        scale: draw.scale,
        ...(draw.theme === undefined ? {} : { theme: draw.theme }),
        colorScheme: draw.colorScheme,
        output: 'bitmap',
        pace: 'fast'
      });
      if (frame.bitmap === undefined) {
        this.send({ type: 'failed', id: draw.id, message: frame.errors[0] ?? 'it drew no bitmap' });
      } else {
        this.send({ type: 'drawn', id: draw.id, bitmap: frame.bitmap }, [frame.bitmap]);
      }
    } catch (error) {
      this.send({ type: 'failed', id: draw.id, message: error instanceof Error ? error.message : String(error) });
    }
  }
}
