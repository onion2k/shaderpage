// Garden: where the reader lingers, moss and then flowers grow on the ground beside the content, and stay for the visit.
import { gardenKit } from '../../canvas/garden-gpu';
import { effectInfo } from '../../effects/catalog';
import { createGarden } from '../../effects/garden';
import gardenShader from '../../effects/garden.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { EffectModule } from '../module';

export const gardenModule: EffectModule = {
  info: effectInfo('garden'),
  source: () => withCommon(gardenShader),
  kit: gardenKit,
  setup: ({ settings }) => {
    // Made once for the visit: `reset` does not clear it, and there is no `clear`, so switching effect, choosing it
    // again and turning effects off and on all keep what grew.
    const garden = createGarden();
    // The pointer hooks are told of every move whichever effect is drawn; a click plants a seed only while this one is.
    let drawing = false;
    return {
      reset: () => {
        drawing = false;
      },
      simulate: ({ clock, canvas, container }) => {
        drawing = true;
        return garden.plan(
          clock.now(),
          {
            pageWidth: container.scrollWidth,
            pageHeight: container.scrollHeight,
            scrollLeft: container.scrollLeft,
            scrollTop: container.scrollTop,
            viewWidth: canvas.clientWidth,
            viewHeight: canvas.clientHeight,
          },
          { grows: settings.grows, reading: settings.reading },
        );
      },
      pointerMove: ({ view }) => garden.point(view),
      pointerDown: ({ view, page, now }) => {
        garden.point(view);
        if (drawing) garden.seed(page, now);
      },
      pointerLeave: () => garden.point(null),
    };
  },
};
