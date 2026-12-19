import { percent, type PaintSurface, type UiChild } from 'gesso-core';
import { Button, Viewport } from 'gesso-components';
import { computed, Each, internalState, Show } from 'gesso-framework';

// #region plan
/** The studio's floor, in centimetres: 1600 by 1000. */
const FLOOR_WIDTH = 1600;
const FLOOR_HEIGHT = 1000;

/** The twelve wheels, in two rows, and the fixed parts of the room. */
export const WHEELS = Array.from({ length: 12 }, (_, index) => ({
  name: `Wheel ${index + 1}`,
  x: 80 + (index % 6) * 160,
  y: 120 + Math.floor(index / 6) * 300
}));
const WHEEL_SIZE = 120;
const AREAS = [
  { name: 'Kiln A', x: 1120, y: 120, width: 180, height: 180 },
  { name: 'Kiln B', x: 1340, y: 120, width: 180, height: 180 },
  { name: 'Glaze bench', x: 1120, y: 420, width: 400, height: 120 },
  { name: 'Drying shelves', x: 80, y: 760, width: 1440, height: 140 }
];

/** The floor again, small, for the minimap. */
function drawFloor(surface: PaintSurface, scale: number): void {
  surface.fillColor('controlBackground');
  surface.beginPath();
  surface.rect(0, 0, FLOOR_WIDTH * scale, FLOOR_HEIGHT * scale);
  surface.fill();
  surface.fillColor('textMuted');
  for (const part of [...WHEELS.map(wheel => ({ ...wheel, width: WHEEL_SIZE, height: WHEEL_SIZE })), ...AREAS]) {
    surface.beginPath();
    surface.rect(part.x * scale, part.y * scale, part.width * scale, part.height * scale);
    surface.fill();
  }
}
// #endregion plan

// #region viewport
/**
 * The studio's floor plan, larger than its window. The studio lead
 * picks the wheel for the next student: a wheel is a button, so a press
 * on one picks it, and a drag on the floor pans.
 */
export function FloorPlan(): UiChild {
  const chosen = internalState('Wheel 3');
  return (
    <column width={percent(100)} height={percent(100)} padding={16}>
      <Viewport
        label="Studio floor plan"
        flexGrow={1}
        minHeight={0}
        contentWidth={FLOOR_WIDTH}
        contentHeight={FLOOR_HEIGHT}
        minimap
        minimapPaint={drawFloor}
        controls
        content={
          <box width={FLOOR_WIDTH} height={FLOOR_HEIGHT} backgroundColor="background">
            <Each of={AREAS} by={area => area.name}>
              {area => (
                <box
                  position="absolute"
                  left={area.x}
                  top={area.y}
                  width={area.width}
                  height={area.height}
                  padding={16}
                  borderRadius={8}
                  backgroundColor="surface">
                  <text text={area.name} textStyle="title" color="textMuted" />
                </box>
              )}
            </Each>
            <Each of={WHEELS} by={wheel => wheel.name}>
              {wheel => (
                <column position="absolute" left={wheel.x} top={wheel.y} width={WHEEL_SIZE} gap={8}>
                  <Button
                    label={wheel.name}
                    variant="outlined"
                    width={percent(100)}
                    height={WHEEL_SIZE}
                    onClick={() => (chosen.value = wheel.name)}
                  />
                  <Show when={computed(() => chosen.value === wheel.name)}>
                    {() => <text text="Next student" textStyle="label" color="primary" />}
                  </Show>
                </column>
              )}
            </Each>
          </box>
        }
      />
    </column>
  );
}
// #endregion viewport
