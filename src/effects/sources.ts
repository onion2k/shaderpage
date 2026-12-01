// The shader text every page needs whichever effect it draws: the shared file, joined in front of each effect's own,
// and the module that makes the readability halo. An effect's own shader is imported by its module under `src/fx/effects/`
// and no longer here, so that a page which draws one effect carries one. The tests read the same files from disk and
// join them the same way, so what they hold is what is compiled.
import common from './common.wgsl?raw';
import groundMap from './ground-map.wgsl?raw';
import halo from './halo.wgsl?raw';

/** The whole text of a shader module: the shared file, then the effect's own (or the shared pass's). */
export function withCommon(own: string): string {
  return `${common}\n${own}`;
}

/** The text of the module that makes the halo. */
export const haloSource = (): string => withCommon(halo);

/** The text of the module that draws the ground texture's bands: it stands alone, with no shared file and no bindings. */
export const groundMapSource = (): string => groundMap;
