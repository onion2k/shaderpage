// Smoke and fire: flames at the headings' fuel lines and smoke that rises round the cards, stirred by the pointer.
import { smokeKit } from '../../canvas/smoke-gpu';
import { effectInfo } from '../../effects/catalog';
import { createSmoke, fuelCells } from '../../effects/smoke';
import smokeShader from '../../effects/smoke.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const smokeModule: EffectModule = {
  info: effectInfo('smoke'),
  source: () => withCommon(smokeShader),
  kit: smokeKit,
  setup: ({ settings }) => {
    const smoke = createSmoke();
    return {
      reset: ({ x, y }) => smoke.reset(x, y),
      // The flames burn at the fuel lines in view, at full strength when the test API holds the light at its brightest.
      simulate: ({ clock, textureScroll, limit, blocks, canvas, heldLight }) =>
        smoke.plan(
          clock.now(),
          textureScroll,
          fuelCells(blocks, textureScroll.y, canvas.clientHeight),
          heldLight ? 1 : settings.fire,
          limit,
          settings.rise,
        ),
      pointerMove: ({ view, now }) => smoke.stir(view, now),
      pointerDown: ({ view }) => smoke.press(view),
      pointerLeave: () => smoke.leave(),
      hold: (value) => smoke.hold(typeof value === 'object' ? value : null),
    };
  },
};
