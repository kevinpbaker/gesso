import { describe, expect, it } from 'vitest';

import { PaintRecorder, replayPaint } from './PaintRecording';
import { PaintTarget, type PaintResolver } from './PaintTarget';
import { RecordingPaintContext } from './RenderTestUtils';

const resolver: PaintResolver = { color: () => ({ r: 0, g: 0, b: 0, a: 1 }), gradient: () => undefined };

describe('a blend mode', () => {
  it('is the canvas’s composite operation by name, normal its source-over', () => {
    const context = new RecordingPaintContext();
    const target = new PaintTarget(context, resolver);
    target.blend('multiply');
    expect(context.globalCompositeOperation).toBe('multiply');
    target.blend('normal');
    expect(context.globalCompositeOperation).toBe('source-over');
  });

  it('is recorded and replayed as it was given', () => {
    const recorder = new PaintRecorder();
    recorder.blend('screen');
    const recording = recorder.finish();
    expect(recording.ops).toEqual([{ op: 'blend', mode: 'screen' }]);
    const context = new RecordingPaintContext();
    replayPaint(recording, new PaintTarget(context, resolver));
    expect(context.globalCompositeOperation).toBe('screen');
  });
});
