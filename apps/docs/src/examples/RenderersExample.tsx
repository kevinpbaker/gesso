import { percent, type UiChild } from 'gesso-core';
import { computed, FrameService, type ComponentContext, type Inputs } from 'gesso-framework';

/** What a backend is called on screen. */
const BACKEND_NAMES: Readonly<Record<string, string>> = {
  canvas2d: 'Canvas2D',
  webgpu: 'WebGPU',
  pending: 'Waiting for the GPU'
};

/**
 * Whether this thread has the WebGPU entry point, which is the check
 * `renderer: 'auto'` makes before it asks for a device.
 */
function webGPUOffered(): boolean {
  return typeof navigator !== 'undefined' && (navigator as { gpu?: unknown }).gpu !== undefined;
}

// #region details
/**
 * The "About" panel of the shop's admin, the part support asks for in
 * a bug report: which backend drew the screen, read from the frames
 * themselves rather than from the option the app was created with.
 */
export function AppDetails(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const frames = ctx.inject(FrameService).frames;
  // Every frame reports the backend that painted it.
  const drawnBy = computed(read => BACKEND_NAMES[read(frames)?.renderer ?? 'pending']);

  return (
    <column gap={10} padding={20} width={percent(100)} height={percent(100)} y="center">
      <text text="Juniper Admin" textStyle="title" />
      <row gap={12}>
        <text text="Drawn with" textStyle="bodySmall" color="textMuted" width={150} />
        <text text={drawnBy} textStyle="bodySmall" />
      </row>
      <row gap={12}>
        <text text="WebGPU in this thread" textStyle="bodySmall" color="textMuted" width={150} />
        <text text={webGPUOffered() ? 'Offered' : 'Not offered'} textStyle="bodySmall" />
      </row>
    </column>
  );
}
// #endregion details
