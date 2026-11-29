// Ink bleed: the pointer is wet, and where it passes the ink of the content beside it wicks out along the paper's fibres.
import { inkKit } from '../../canvas/ink-gpu';
import { effectInfo } from '../../effects/catalog';
import { createInk, type InkSettings } from '../../effects/ink';
import inkShader from '../../effects/ink.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const inkModule: EffectModule = {
  info: effectInfo('ink'),
  source: () => withCommon(inkShader),
  kit: inkKit,
  setup: ({ settings }) => {
    const ink = createInk();
    const now = (): InkSettings => ({
      brush: settings.brush,
      spread: settings.spread,
      dries: settings.dries,
      fades: settings.fades,
    });
    return {
      reset: ({ x, y }) => ink.reset(x, y),
      busy: (time) => ink.busy(time, now()),
      simulate: ({ clock, textureScroll, limit }) => ink.plan(clock.now(), textureScroll, limit, now()),
      pointerMove: ({ view, now: time }) => ink.brush(view, time),
      pointerDown: ({ view, now: time }) => ink.splash(view, time),
      pointerLeave: () => ink.leave(),
    };
  },
};
