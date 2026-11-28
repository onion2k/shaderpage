// Snow: soft flakes that rest on the letters and the slabs, blown by a wind, brushed by the pointer, glinting.
import { snowKit } from '../../canvas/snow-gpu';
import { effectInfo } from '../../effects/catalog';
import { createSnow } from '../../effects/snow';
import snowShader from '../../effects/snow.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const snowModule: EffectModule = {
  info: effectInfo('snow'),
  source: () => withCommon(snowShader),
  kit: snowKit,
  setup: ({ settings }) => {
    const snow = createSnow();
    return {
      reset: ({ x, y }) => snow.reset(x, y),
      simulate: ({ clock, textureScroll, limit }) =>
        snow.plan(clock.now(), textureScroll, limit, {
          size: settings.size,
          wind: settings.wind,
          glints: settings.glints,
        }),
      pointerMove: ({ view, now }) => snow.brush(view, now),
      pointerLeave: () => snow.leave(),
      hold: (value) => snow.hold(typeof value === 'number' ? value : null),
    };
  },
};
