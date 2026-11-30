// The generic path's three readers for a host page, made for one root: its ground (read, and kept for the measure,
// which judges a background against it), its tints and its blocks. A page that is not the brochure hands these to
// `mount` in place of the brochure's own (main.ts, measure.ts). Nothing here decides: ground.ts, tints.ts and
// measure-generic.ts do, and are held by their unit tests.
import { groundMode, type GroundMode } from '../effects/ground-mode';
import { measureGeneric } from './measure-generic';
import { findCarriers, readGround } from './ground';
import { readTints } from './tints';
import type { MountOptions } from './mount';

export function genericReaders(root: HTMLElement): Pick<MountOptions, 'ground' | 'tints' | 'measure' | 'carriers'> {
  let measure: ReturnType<typeof measureGeneric> | undefined;
  let mode: GroundMode = 0;
  return {
    ground() {
      const reading = readGround(root);
      measure = measureGeneric(reading.colour);
      mode = groundMode(reading.colour);
      return reading;
    },
    carriers: (site, colours) => findCarriers(site, colours),
    tints: () => readTints(root, mode),
    measure(container) {
      return measure ? measure(container) : [];
    },
  };
}
