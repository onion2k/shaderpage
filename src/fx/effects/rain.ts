// Rain on the glass: drops that bend the page beneath them. Nothing of its own to keep.
import { effectInfo } from '../../effects/catalog';
import rainShader from '../../effects/rain.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const rainModule: EffectModule = {
  info: effectInfo('rain'),
  source: () => withCommon(rainShader),
  setup: () => ({}),
};
