// Ripples: the press's ring and the scroll's bend. The ripple list and the scroll sum are the core's, since they decide when a frame is drawn, so the effect has nothing of its own to keep.
import { effectInfo } from '../../effects/catalog';
import ripplesShader from '../../effects/ripples.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const ripplesModule: EffectModule = {
  info: effectInfo('ripples'),
  source: () => withCommon(ripplesShader),
  setup: () => ({}),
};
