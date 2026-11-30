// Shadows: a soft contact shadow under each painted block. Still, and nothing of its own to keep.
import { effectInfo } from '../../effects/catalog';
import shadowsShader from '../../effects/shadows.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const shadowsModule: EffectModule = {
  info: effectInfo('shadows'),
  source: () => withCommon(shadowsShader),
  setup: () => ({}),
};
