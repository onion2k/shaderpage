// Water: a pool of particles that runs down the page and collects on its rules, poured by a press.
import { waterKit } from '../../canvas/water-gpu';
import { effectInfo } from '../../effects/catalog';
import waterShader from '../../effects/water.wgsl?raw';
import { withCommon } from '../../effects/sources';
import { createWater } from '../../effects/water';
import type { EffectModule } from '../module';

export const waterModule: EffectModule = {
  info: effectInfo('water'),
  source: () => withCommon(waterShader),
  kit: waterKit,
  setup: ({ settings }) => {
    const water = createWater();
    return {
      reset: ({ x, y }) => water.reset(x, y),
      simulate: ({ clock, textureScroll, limit, blocks, canvas, container }) =>
        water.plan(
          clock.now(),
          textureScroll,
          canvas.clientWidth,
          limit,
          { viewHeight: canvas.clientHeight, scrollTop: container.scrollTop, blocks },
          { flow: settings.flow, thickness: settings.thickness },
        ),
      // The pour is where a button is held, and stops where it is let go, wherever the pointer has gone.
      pointerMove: ({ view, pressed }) => {
        if (pressed) water.pour(view);
      },
      pointerDown: ({ view }) => water.pour(view),
      pointerUp: () => water.pour(null),
      pointerLeave: () => water.pour(null),
      hold: (value) => water.pour(typeof value === 'object' ? value : null),
    };
  },
};
