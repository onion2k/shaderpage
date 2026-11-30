// Dappled shade: light through swaying leaves on the ground. Nothing of its own to keep.
import { effectInfo } from '../../effects/catalog';
import dappleShader from '../../effects/dapple.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const dappleModule: EffectModule = {
  info: effectInfo('dapple'),
  source: () => withCommon(dappleShader),
  setup: () => ({}),
};
