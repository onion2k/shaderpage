// The brochure, and only the brochure: it reveals the small form and answers it, owns the effects control and its note,
// the effect menu and the settings panel, and wires the test API. Everything that moves the page into the canvas and
// draws it through an effect is the core's (fx/mount.ts), handed the brochure's own ways of measuring its blocks and
// reading its tokens, and a registry of the nine effects. Where the browser cannot draw the page through a shader, or
// the GPU later fails, the page is put back as plain HTML and the control says why. Without this file the page is
// still whole: it just never moves.
import { heldClock, realClock } from './clock';
import { DEFAULT_EFFECT, EFFECTS, isEffectId, type EffectId } from './effects/catalog';
import { parseColour, type Colour } from './effects/colour';
import { SETTINGS, type SettingValues } from './effects/settings';
import { TINTS } from './effects/tints';
import { causticsModule } from './fx/effects/caustics';
import { cobwebsModule } from './fx/effects/cobwebs';
import { dissolveModule } from './fx/effects/dissolve';
import { feedPointer } from './fx/feed';
import { gardenModule } from './fx/effects/garden';
import { shadowsModule } from './fx/effects/shadows';
import { paperModule } from './fx/effects/paper';
import { dappleModule } from './fx/effects/dapple';
import { stretchModule } from './fx/effects/stretch';
import { godraysModule } from './fx/effects/godrays';
import { inkModule } from './fx/effects/ink';
import { neonModule } from './fx/effects/neon';
import { rainModule } from './fx/effects/rain';
import { ripplesModule } from './fx/effects/ripples';
import { smokeModule } from './fx/effects/smoke';
import { snowModule } from './fx/effects/snow';
import { waterModule } from './fx/effects/water';
import type { GroundReading } from './fx/ground';
import { mount, type Tints } from './fx/mount';
import { reply } from './hello';
import { readLink, writeLink } from './link';
import { measureBlocks } from './measure';
import { createMenu, type Menu } from './menu';
import type { SiteHooks } from './test-api';

/** Every effect the brochure can draw, in the menu's order. Each module imports only its own shaders and kit. */
const REGISTRY = [
  ripplesModule,
  godraysModule,
  cobwebsModule,
  snowModule,
  smokeModule,
  waterModule,
  neonModule,
  causticsModule,
  rainModule,
  dissolveModule,
  inkModule,
  gardenModule,
  shadowsModule,
  paperModule,
  dappleModule,
  stretchModule,
];

function wireHello(): void {
  const form = document.querySelector<HTMLFormElement>('#hello-form');
  const fallback = document.querySelector<HTMLElement>('#hello-fallback');
  const input = document.querySelector<HTMLInputElement>('#name');
  const out = document.querySelector<HTMLElement>('#reply');
  if (!form || !fallback || !input || !out) return;
  form.hidden = false;
  fallback.hidden = true;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    out.textContent = reply(input.value);
    if (input.value.trim() === '') input.focus();
  });
}

/** The ground colour as the stylesheet says it. A value that cannot be read stops effects, rather than being guessed. */
function readGround(): GroundReading {
  const text = getComputedStyle(document.documentElement).getPropertyValue('--ground');
  const colour = parseColour(text);
  if (!colour) throw new Error(`the --ground token, "${text.trim()}", is not a colour the shaders can read`);
  return { colour, blocked: null };
}

/** A token's colour, from the stylesheet. */
function readToken(name: string): Colour {
  const text = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`);
  const colour = parseColour(text);
  if (!colour) throw new Error(`the --${name} token, "${text.trim()}", is not a colour the shaders can read`);
  return colour;
}

/** The colours each effect is handed, as `TINTS` names the tokens. */
function readTints(): Tints {
  const out: Tints = {};
  for (const [id, names] of Object.entries(TINTS)) {
    // The brochure's ground is dark and it has the one set of tokens: its light set is the same colours, never drawn.
    const tint = readToken(names.tint);
    const tint2 = names.tint2 ? readToken(names.tint2) : undefined;
    out[id as EffectId] = { tint, tint2, tintLight: tint, tint2Light: tint2 };
  }
  return out;
}

function start(): void {
  wireHello();

  const site = document.querySelector<HTMLElement>('#site');
  const effectsControl = document.querySelector<HTMLButtonElement>('#effects');
  const note = document.querySelector<HTMLElement>('#effects-note');
  if (!site || !effectsControl || !note) return;
  const control = effectsControl;

  // `?test` holds the clock and stepped by the test; `?test=live` has the same `window.site` with real time and the
  // real animation-frame loop, so that what a visitor gets can be measured too.
  const params = new URLSearchParams(location.search);
  const testMode = params.has('test');
  const held = testMode && params.get('test') !== 'live' ? heldClock() : undefined;
  // `?test&break=snow` makes that effect's shader text invalid, so that a failed build can be seen in the menu.
  const broken = testMode ? params.get('break') : null;
  // `?effect=snow&wind=1.5` opens on that effect with those settings; what could not be read is said, once each.
  const link = readLink(location.search);
  for (const line of link.lines) console.warn(line);
  const first = link.effect ?? DEFAULT_EFFECT;
  const sources = broken && isEffectId(broken) ? { [broken]: 'this is not a shader' } : undefined;

  // What the menu shows of the core's state: told on every change, so it acts only on what is new.
  let shownEffect: EffectId | undefined;
  const shownFailed = new Set<EffectId>();
  let menu: Menu | null = null;
  // The control's three states: on and off are one toggle button, and unavailable is disabled with its reason.
  const fx = mount({
    root: site,
    modules: REGISTRY,
    measure: measureBlocks,
    ground: readGround,
    tints: readTints,
    clock: held ?? realClock(),
    stepped: held !== undefined,
    sources,
    first,
    onState: ({ wanted, reason, effect, failed }) => {
      menu?.show(reason === null);
      if (reason !== null) {
        control.hidden = false;
        control.disabled = true;
        control.removeAttribute('aria-pressed');
        control.textContent = 'Effects: unavailable in this browser';
        note.textContent = reason;
        note.hidden = false;
      } else {
        control.hidden = false;
        control.disabled = false;
        control.setAttribute('aria-pressed', String(wanted));
        control.textContent = wanted ? 'Effects: on' : 'Effects: off';
        note.hidden = true;
        note.textContent = '';
      }
      for (const [id, why] of failed) {
        if (shownFailed.has(id)) continue;
        shownFailed.add(id);
        menu?.fail(id, why);
        shownEffect = undefined;
      }
      if (effect !== shownEffect) {
        shownEffect = effect;
        menu?.choose(effect);
      }
    },
  });

  for (const [name, value] of Object.entries(link.values)) fx.setSetting(first, name, value);

  // The address follows the visitor: rewritten, never added to, on a choice and on a slider let go. Where effects
  // cannot run the menu is hidden and nothing is written.
  function writeAddress(): void {
    if (fx.state().reason !== null) return;
    const id = fx.state().effect;
    const to = writeLink(location.search, location.hash, id, fx.settings(id));
    if (to !== location.search + location.hash) history.replaceState(history.state, '', location.pathname + to);
  }

  menu = createMenu(
    (id) =>
      void fx.choose(id).then(() => {
        writeAddress();
      }),
    {
      values: (id) => fx.settings(id),
      set: (id, name, value) => fx.setSetting(id, name, value),
      reset: (id) => {
        for (const s of SETTINGS[id]) fx.setSetting(id, s.name, s.default);
        menu?.refresh(id);
        writeAddress();
      },
      commit: writeAddress,
    },
  );
  menu?.choose(first);
  shownEffect = first;

  const hooks: SiteHooks = {
    clock: held,
    frame: () => fx.frame(),
    render: () => fx.render(),
    state: () => ({
      ...fx.state(),
      settings: Object.fromEntries(EFFECTS.map((e) => [e.id, { ...fx.settings(e.id) }])) as Record<
        EffectId,
        SettingValues
      >,
      webs: fx.hooks('cobwebs')?.webs?.(fx.state().time) ?? [],
    }),
    effects: (on) => fx.request(on),
    effect: (id) => fx.choose(id),
    settings: (id, values) => {
      for (const [name, value] of Object.entries(values)) fx.setSetting(id, name, value);
      menu?.refresh(id);
      return { ...fx.settings(id) };
    },
    blocks: () => fx.blocks(),
    light: (point) => {
      const view = fx.holdLight(point);
      if (!view || !point) return { held: point !== null, tubes: [] };
      const top = view.container.scrollTop;
      return {
        held: true,
        tubes: (fx.hooks('neon')?.tubes?.(view) ?? []).map((t) => ({
          x1: t.x1,
          y1: t.y1 - top,
          x2: t.x2,
          y2: t.y2 - top,
          level: t.level,
          cool: t.cool,
        })),
      };
    },
    halo: (points, which) => fx.halo(points, which),
    gust: (point) => fx.hold('smoke', point),
    wind: (strength) => fx.hold('snow', strength),
    pour: (point) => fx.hold('water', point),
    scatter: (on) => fx.hold('dissolve', on ? 1 : null),
    pointer: (kind, point, pressed) =>
      feedPointer(
        fx,
        EFFECTS.map((e) => e.id),
        kind,
        point,
        pressed,
      ),
    read: (request) => fx.read(request),
    loseDevice: () => fx.loseDevice(),
    timings: () => fx.timings(),
  };

  async function run(): Promise<void> {
    if (testMode) {
      const { installTestApi } = await import('./test-api');
      installTestApi(hooks);
    }
    // The visitor's own press: from here on the system's setting no longer moves the control.
    control.addEventListener('click', () => void fx.toggle());
    await fx.start();
  }
  void run();
}

start();
