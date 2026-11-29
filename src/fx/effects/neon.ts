// Neon: tubes along the page's headings and edges, struck one after another, humming and now and then stuttering.
import { tubeLines, type Block, type Line } from '../../effects/boxes';
import { effectInfo } from '../../effects/catalog';
import { neonLevel, NEON_BRIGHTEST, placeTubes, tubesInView } from '../../effects/light';
import neonShader from '../../effects/neon.wgsl?raw';
import { withCommon } from '../../effects/sources';
import type { DrawnTube, EffectModule, View } from '../module';

export const neonModule: EffectModule = {
  info: effectInfo('neon'),
  source: () => withCommon(neonShader),
  setup: ({ settings }) => {
    /** The tubes' lines, in page coordinates, made again whenever the blocks are. */
    let lines: Line[] = [];
    /** The tubes to draw, in page coordinates, each as lit as the clock (or the test API's hold) says. */
    const tubes = ({ canvas, container, since, heldLight }: View): DrawnTube[] =>
      tubesInView(lines, container.scrollTop, canvas.clientHeight).map(({ index, line, cool }) => ({
        x1: line.x1,
        y1: line.y1,
        x2: line.x2,
        y2: line.y2,
        level: heldLight ? NEON_BRIGHTEST : neonLevel(index, since, settings.flicker),
        cool,
      }));
    return {
      remeasure(blocks: readonly Block[]) {
        lines = placeTubes(tubeLines(blocks, 0, Infinity), blocks);
      },
      clear() {
        lines = [];
      },
      uniforms: (view) => ({ tubes: tubes(view) }),
      tubes,
    };
  },
};
