// A stepped pointer, for a test's `site.sweep`: every effect's own pointer hooks are told of a pointer at a point of the
// view (CSS px from the canvas's corner) at the clock's time, as a real pointer event tells them, so that a sweep and the
// picture after it are the same every run. The ripples, and the pointer the shaders read, are not told: a sweep is for the
// effects' own hooks. Used by the brochure's test API and the host fixture's; no drop-in file imports it.
import type { EffectId } from '../effects/catalog';
import type { Mount } from './mount';
import type { Point } from './module';

export function feedPointer(
  fx: Pick<Mount, 'view' | 'hooks'>,
  ids: readonly EffectId[],
  kind: 'move' | 'down' | 'up' | 'leave',
  point: Point,
  pressed: boolean,
): void {
  const view = fx.view();
  if (!view) return;
  const at = {
    view: point,
    page: { x: point.x + view.container.scrollLeft, y: point.y + view.container.scrollTop },
    now: view.clock.now(),
    pressed,
    touch: false,
  };
  for (const id of ids) {
    const h = fx.hooks(id);
    if (kind === 'move') h?.pointerMove?.(at);
    else if (kind === 'down') h?.pointerDown?.(at);
    else if (kind === 'up') h?.pointerUp?.();
    else h?.pointerLeave?.();
  }
}
