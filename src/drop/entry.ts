// The one entry every drop-in file shares: `start(module)` turns a script tag into an effect on the page. It reads its
// own tag at once (`document.currentScript` is null after the script has run), waits for the document, and then mounts
// the core with the generic readers and the one module it was handed. Nothing here is the brochure's, and there is no
// test API and no dynamic import, so a file holds one effect and makes no other request. What it decides is in decide.ts.
import { probe } from '../canvas/support';
import { realClock } from '../clock';
import type { EffectModule } from '../fx/module';
import { genericReaders } from '../fx/generic';
import { GROUND_BLOCKED } from '../fx/ground';
import { mount, type ControlState, type Mount } from '../fx/mount';
import {
  alreadyRunningLine,
  controlView,
  decideStart,
  effectsOffLine,
  foreignImages,
  foreignImagesLine,
  parseAttributes,
  CONTROL_ATTRIBUTE,
  ROOT_ATTRIBUTE,
  rootLine,
  TAG,
  type Attribute,
  type FxState,
} from './decide';

export interface Fx {
  readonly effect: FxState['effect'];
  on(): Promise<void>;
  off(): Promise<void>;
  toggle(): Promise<void>;
  state(): FxState;
}

declare global {
  interface Window {
    fx?: Fx;
  }
}

function found(selector: string, what: string): HTMLElement | null {
  try {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) console.warn(rootLine(what, selector, 'matches'));
    return element;
  } catch {
    console.warn(rootLine(what, selector, 'invalid'));
    return null;
  }
}

export function start(module: EffectModule): void {
  const id = module.info.id;
  // Read now: after this script has run, `currentScript` is null.
  const script = document.currentScript;
  if (window.fx) {
    console.warn(alreadyRunningLine(id));
    return;
  }

  const decision = decideStart({
    existing: false,
    has: probe(),
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    still: module.info.still,
  });
  let current: FxState = {
    effect: id,
    on: decision.kind === 'run' && decision.on,
    running: false,
    reason: decision.kind === 'unsupported' ? decision.reason : null,
  };
  let core: Mount | undefined;
  let ready: Promise<void> = Promise.resolve();
  let announced: string | null = null;
  let control: HTMLElement | null = null;
  let shown = false;
  // The root once it is known, and whether the images left out of the canvas have been said (once for a page).
  let wrappedRoot: HTMLElement | null = null;
  let imagesSaid = false;
  // The control is not touched until the first decision is in: the effect is wanted before it is standing.
  let settled = false;

  function publish(next: FxState): void {
    const changed = JSON.stringify(next) !== JSON.stringify(current);
    current = next;
    syncControl();
    if (next.reason !== null && next.reason !== announced) {
      announced = next.reason;
      // A ground that cannot be drawn flat is said by the core, in its own line.
      if (next.reason !== GROUND_BLOCKED) console.info(effectsOffLine(next.reason));
    }
    if (next.running && !imagesSaid && wrappedRoot) {
      imagesSaid = true;
      const count = foreignImages(
        Array.from(wrappedRoot.querySelectorAll('img'), (img) => ({
          currentSrc: img.currentSrc,
          crossorigin: img.hasAttribute('crossorigin'),
        })),
        location.origin,
      );
      if (count > 0) console.info(foreignImagesLine(count));
    }
    if (changed) document.dispatchEvent(new CustomEvent<FxState>('fx:state', { detail: { ...next } }));
  }

  function syncControl(): void {
    if (!control || !settled) return;
    const view = controlView(current);
    if (view.show) {
      control.removeAttribute('hidden');
      control.setAttribute('aria-pressed', String(view.pressed));
      shown = true;
    } else if (shown) {
      control.setAttribute('hidden', '');
      control.removeAttribute('aria-pressed');
      shown = false;
    }
  }

  const fx: Fx = {
    effect: id,
    on: async () => {
      await ready;
      await core?.on();
    },
    off: async () => {
      await ready;
      await core?.off();
    },
    toggle: async () => {
      await ready;
      await core?.toggle();
    },
    state: () => ({ ...current }),
  };
  window.fx = fx;

  if (decision.kind === 'unsupported') {
    console.info(effectsOffLine(decision.reason));
    announced = decision.reason;
    return;
  }

  const attributes: Attribute[] = script
    ? Array.from(script.attributes, (a) => ({ name: a.name, value: a.value }))
    : [];
  const parsed = parseAttributes(id, attributes);
  for (const warning of parsed.warnings) console.warn(`${TAG} ${warning}`);

  const begin = (): void => {
    const rootSelector = script?.getAttribute(ROOT_ATTRIBUTE);
    const root = rootSelector ? found(rootSelector, ROOT_ATTRIBUTE) : document.body;
    if (!root) {
      // An unusable root is not replaced by the whole page: nothing is wrapped.
      // `found` has said why, in its own line.
      const why = `${ROOT_ATTRIBUTE} names no element, so nothing was wrapped.`;
      announced = why;
      publish({ ...current, on: false, reason: why });
      return;
    }
    wrappedRoot = root;
    const controlSelector = script?.getAttribute(CONTROL_ATTRIBUTE);
    control = controlSelector ? found(controlSelector, CONTROL_ATTRIBUTE) : null;
    control?.addEventListener('click', () => void fx.toggle());

    core = mount({
      root,
      modules: [module],
      first: id,
      ...genericReaders(root),
      clock: realClock(),
      onState: (state: ControlState) => {
        const running = core?.state().wrapped ?? false;
        publish({ effect: id, on: state.wanted, running, reason: state.reason });
      },
    });
    for (const [name, value] of Object.entries(parsed.values)) core.setSetting(id, name, value);
    ready = core.start().then(() => {
      settled = true;
      publish({ ...current, running: core?.state().wrapped ?? false });
    });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin, { once: true });
  else begin();
}
