// The shader text of each effect, joined to the shared file, as the renderer compiles it. The tests read the same
// files from disk and join them the same way, so what they hold is what is compiled.
import caustics from './caustics.wgsl?raw';
import cobwebs from './cobwebs.wgsl?raw';
import common from './common.wgsl?raw';
import godrays from './godrays.wgsl?raw';
import halo from './halo.wgsl?raw';
import neon from './neon.wgsl?raw';
import rain from './rain.wgsl?raw';
import ripples from './ripples.wgsl?raw';
import smoke from './smoke.wgsl?raw';
import snow from './snow.wgsl?raw';
import smokeStep from './smoke-step.wgsl?raw';
import snowFlakes from './snow-flakes.wgsl?raw';
import snowStep from './snow-step.wgsl?raw';
import waterStep from './water-step.wgsl?raw';
import solid from './solid.wgsl?raw';
import water from './water.wgsl?raw';
import type { EffectId } from './catalog';

const own: Record<EffectId, string> = { ripples, godrays, cobwebs, snow, smoke, water, neon, caustics, rain };

/** The whole text of an effect's shader module: the shared file, then the effect's own. */
export function effectSource(id: EffectId): string {
  return `${common}\n${own[id]}`;
}

/** The text of the module that makes the halo. */
export const haloSource = `${common}\n${halo}`;

/** The module that makes a simulation's solid grid from the page (solid.wgsl), joined behind the shared file. */
export const solidSource = `${common}\n${solid}`;

/** The snow's stepping rules: a module of its own, which shares nothing with the draw. */
export const snowStepSource = snowStep;

/** The snow's flakes drawn into their layer: a module of its own too. */
export const snowFlakesSource = snowFlakes;

/** The smoke's fluid passes: a module of its own. */
export const smokeStepSource = smokeStep;

/** The water's passes: a module of its own. */
export const waterStepSource = waterStep;
