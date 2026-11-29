// Dissolve: a fast swipe blows the page's content apart into grains that fall and pile, and fly home once it is left be.
import { dissolveKit } from '../../canvas/dissolve-gpu';
import { effectInfo } from '../../effects/catalog';
import { createDissolve, type DissolveSettings } from '../../effects/dissolve';
import dissolveShader from '../../effects/dissolve.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const dissolveModule: EffectModule = {
  info: effectInfo('dissolve'),
  source: () => withCommon(dissolveShader),
  kit: dissolveKit,
  setup: ({ settings }) => {
    const dissolve = createDissolve();
    const now = (): DissolveSettings => ({
      brush: settings.brush,
      breakSpeed: settings.speed,
      gravity: settings.gravity,
      reform: settings.reform,
    });
    return {
      reset: ({ x, y }) => dissolve.reset(x, y),
      busy: (time) => dissolve.busy(time, now()),
      simulate: ({ clock, textureScroll, limit }) => dissolve.plan(clock.now(), textureScroll, limit, now()),
      pointerMove: ({ view, page, now: time }) => dissolve.brush(view, page, time),
      pointerDown: ({ page, now: time }) => dissolve.press(page, time),
      pointerLeave: () => dissolve.leave(),
      hold: (value) => dissolve.hold(value !== null),
    };
  },
};
