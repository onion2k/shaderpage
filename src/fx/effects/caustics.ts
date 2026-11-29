// Caustics: the moving net of light, from noise on the ground alone. Nothing of its own to keep.
import { effectInfo } from '../../effects/catalog';
import causticsShader from '../../effects/caustics.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const causticsModule: EffectModule = {
  info: effectInfo('caustics'),
  source: () => withCommon(causticsShader),
  setup: () => ({}),
};
