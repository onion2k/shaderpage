// Godrays: the light at the pointer, or drifting where there is none.
import { effectInfo } from '../../effects/catalog';
import { godrayLightAt } from '../../effects/light';
import godraysShader from '../../effects/godrays.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const godraysModule: EffectModule = {
  info: effectInfo('godrays'),
  source: () => withCommon(godraysShader),
  setup: () => ({
    uniforms: (view) => {
      const { canvas, heldLight } = view;
      const light = heldLight
        ? { x: heldLight.x / Math.max(1, canvas.clientWidth), y: heldLight.y / Math.max(1, canvas.clientHeight) }
        : godrayLightAt(view.since, view.pointer, canvas);
      return { light };
    },
  }),
};
