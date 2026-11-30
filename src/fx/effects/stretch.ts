// Scroll stretch: the scroll's bend, taken out of Ripples. The scroll sum is the core's, so the effect has nothing of its own to keep.
import { effectInfo } from '../../effects/catalog';
import stretchShader from '../../effects/stretch.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const stretchModule: EffectModule = {
  info: effectInfo('stretch'),
  source: () => withCommon(stretchShader),
  setup: () => ({}),
};
