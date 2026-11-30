// Paper: grain and fibres on the ground, fixed to the page. Still, and nothing of its own to keep.
import { effectInfo } from '../../effects/catalog';
import paperShader from '../../effects/paper.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const paperModule: EffectModule = {
  info: effectInfo('paper'),
  source: () => withCommon(paperShader),
  setup: () => ({}),
};
