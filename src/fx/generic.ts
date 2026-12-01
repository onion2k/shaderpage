// The generic path's three readers for a host page, made for one root: its ground (read, and kept for the measure,
// which judges a background against it), its tints and its blocks. A page that is not the brochure hands these to
// `mount` in place of the brochure's own (main.ts, measure.ts). Nothing here decides: ground.ts, tints.ts and
// measure-generic.ts do, and are held by their unit tests.
import { measureGeneric } from './measure-generic';
import { findCarriers, readGround } from './ground';
import { readTints } from './tints';
import { parseColour } from '../effects/colour';
import type { Band } from './bands';
import type { MountOptions } from './mount';

export function genericReaders(
  root: HTMLElement,
): Pick<MountOptions, 'ground' | 'tints' | 'measure' | 'carriers' | 'bands'> {
  let measure: ReturnType<typeof measureGeneric> | undefined;
  let found: readonly Band[] = [];
  return {
    ground() {
      const reading = readGround(root);
      const carriers = (reading.carriers ?? []).flatMap((el, i) => {
        const colour = parseColour(reading.carrierColours?.[i] ?? '');
        return colour && colour.a > 0 ? [{ el, colour }] : [];
      });
      measure = measureGeneric(reading.colour, carriers);
      return reading;
    },
    carriers: (site, colours) => findCarriers(site, colours),
    tints: () => readTints(root),
    measure(container) {
      const measured = measure ? measure(container) : { blocks: [], bands: [] };
      found = measured.bands;
      return measured.blocks;
    },
    bands: () => found,
  };
}
