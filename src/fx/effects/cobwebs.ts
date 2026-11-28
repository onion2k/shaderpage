// Cobwebs: threads at the page's corners, torn by a quick sweep of the pointer or a tap, and growing back.
import { corners, type Block } from '../../effects/boxes';
import { effectInfo } from '../../effects/catalog';
import cobwebsShader from '../../effects/cobwebs.wgsl?raw';
import { withCommon } from '../../effects/sources';
import { createWebs, extraCorners } from '../../effects/webs';
import type { EffectModule, Point } from '../module';

export const cobwebsModule: EffectModule = {
  info: effectInfo('cobwebs'),
  source: () => withCommon(cobwebsShader),
  setup: ({ settings }) => {
    const webs = createWebs(() => settings.regrow);
    /** Where the pointer last was in page coordinates, and when, for the speed of a sweep. */
    let last: (Point & { at: number }) | null = null;
    return {
      remeasure(blocks: readonly Block[], container) {
        webs.set([...corners(blocks, 0, Infinity), ...extraCorners(blocks, container.scrollWidth)], blocks);
      },
      clear() {
        webs.set([]);
        last = null;
      },
      uniforms: (view) => ({
        webs: webs.visible(view.clock.now(), view.container.scrollTop, view.canvas.clientHeight).map((w) => ({
          x: w.x,
          y: w.y,
          radius: w.kind === 'bridge' ? w.width : w.radius * w.reach,
          seed: w.seed,
          sx: w.kind === 'bridge' ? (0 as const) : w.sx,
          sy: w.kind === 'bridge' ? w.height : w.sy,
          alpha: w.alpha,
          sag: w.sag,
        })),
      }),
      // A quick move through a web tears it: the page's own coordinates, and the clock's own seconds.
      pointerMove({ page, now }) {
        if (last) webs.sweep(last, page, now, now - last.at);
        last = { ...page, at: now };
      },
      // A tap on a touch screen has no move to sweep with: it tears the web it is on.
      pointerDown({ page, now, touch }) {
        if (touch) webs.tearAt(page, now);
      },
      pointerLeave() {
        last = null;
      },
      webs: (now) =>
        webs.list(now).map((w) => ({
          kind: w.kind,
          x: w.x,
          y: w.y,
          sx: w.sx,
          sy: w.sy,
          width: w.width,
          height: w.height,
          radius: w.radius,
          torn: w.torn,
        })),
    };
  },
};
