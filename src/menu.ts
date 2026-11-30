// The effect menu: a disclosure button that opens a panel of native radio buttons, one for each effect. The radios are
// made here from the catalog, so that with no script the page has no menu at all. Arrow keys are the radios' own;
// Escape and a click outside close the panel, and focus goes back to the button. This file touches the menu's
// elements and nothing else; what a choice does is main.ts's.
import { EFFECTS, effectInfo, isEffectId, type EffectId } from './effects/catalog';
import { SETTINGS, type SettingValues } from './effects/settings';

export interface Menu {
  /** Shows which effect is chosen: the radio and the button's words. */
  choose(id: EffectId): void;
  /** Disables an effect's radio and says why beside it. */
  fail(id: EffectId, reason: string): void;
  /** Shown or hidden as a whole; hiding closes the panel. */
  show(visible: boolean): void;
  /** Shows an effect's settings again from the values kept, where that effect's are the ones shown. */
  refresh(id: EffectId): void;
}

/** What the menu asks of the page for the settings: the values kept, a value moved, and Reset. */
export interface SettingsHooks {
  values(id: EffectId): SettingValues;
  /** A value is to be applied: while a slider moves, or, for a count, once it is let go. */
  set(id: EffectId, name: string, value: number): void;
  reset(id: EffectId): void;
  /** A slider has been let go (`change`), after any value it applied: the moment to rewrite the address. */
  commit(id: EffectId): void;
}

export function createMenu(onPick: (id: EffectId) => void, settings: SettingsHooks): Menu | null {
  const root = document.querySelector<HTMLElement>('#menu');
  const button = document.querySelector<HTMLButtonElement>('#menu-button');
  const panel = document.querySelector<HTMLElement>('#menu-panel');
  const list = panel?.querySelector('fieldset');
  if (!root || !button || !panel || !list) return null;

  const radios = new Map<EffectId, HTMLInputElement>();
  const reasons = new Map<EffectId, HTMLElement>();
  for (const { id, label } of EFFECTS) {
    const row = document.createElement('label');
    row.className = 'choice';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'effect';
    radio.value = id;
    const words = document.createElement('span');
    words.textContent = label;
    const why = document.createElement('span');
    why.className = 'why';
    why.id = `why-${id}`;
    why.hidden = true;
    row.append(radio, words, why);
    list.append(row);
    radios.set(id, radio);
    reasons.set(id, why);
  }

  // The settings of the effect chosen, under the radios: a heading, a range and its value in words for each, and Reset.
  const group = document.createElement('div');
  group.className = 'settings';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-labelledby', 'settings-title');
  panel.append(group);
  let shown: EffectId | undefined;
  const rows = new Map<string, { input: HTMLInputElement; out: HTMLOutputElement }>();

  function fill(id: EffectId): void {
    const values = settings.values(id);
    for (const s of SETTINGS[id]) {
      const row = rows.get(s.name);
      if (!row) continue;
      const v = values[s.name] ?? s.default;
      row.input.value = String(v);
      row.out.textContent = s.show(v);
      row.input.setAttribute('aria-valuetext', s.show(v));
    }
  }
  function renderSettings(id: EffectId): void {
    shown = id;
    rows.clear();
    const title = document.createElement('p');
    title.id = 'settings-title';
    title.className = 'settings-title';
    title.textContent = `${effectInfo(id).label} settings`;
    group.replaceChildren(title);
    for (const s of SETTINGS[id]) {
      const row = document.createElement('div');
      row.className = 'setting';
      const head = document.createElement('div');
      head.className = 'setting-head';
      const label = document.createElement('label');
      label.htmlFor = `setting-${s.name}`;
      label.textContent = s.label;
      const out = document.createElement('output');
      out.htmlFor.add(`setting-${s.name}`);
      const input = document.createElement('input');
      input.type = 'range';
      input.id = `setting-${s.name}`;
      input.min = String(s.min);
      input.max = String(s.max);
      input.step = String(s.step);
      head.append(label, out);
      row.append(head, input);
      if (s.note) {
        const note = document.createElement('span');
        note.className = 'setting-note';
        note.id = `setting-${s.name}-note`;
        note.textContent = s.note;
        input.setAttribute('aria-describedby', note.id);
        row.append(note);
      }
      // A count is applied when the slider is let go (`change`), everything else as it moves (`input`).
      input.addEventListener('input', () => {
        const v = Number(input.value);
        out.textContent = s.show(v);
        input.setAttribute('aria-valuetext', s.show(v));
        if (!s.rebuild) settings.set(id, s.name, v);
      });
      input.addEventListener('change', () => {
        if (s.rebuild) settings.set(id, s.name, Number(input.value));
        settings.commit(id);
      });
      group.append(row);
      rows.set(s.name, { input, out });
    }
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'quiet';
    reset.textContent = 'Reset';
    reset.addEventListener('click', () => settings.reset(id));
    group.append(reset);
    fill(id);
  }

  const isOpen = () => !panel.hidden;
  /** The panel is as tall as the room under it, and scrolls inside that: in a short view (zoomed in) it would not fit. */
  function fit(): void {
    const room = window.innerHeight - panel!.getBoundingClientRect().top - 8;
    panel!.style.setProperty('--room', `${Math.max(120, room)}px`);
  }
  function open(): void {
    panel!.hidden = false;
    button!.setAttribute('aria-expanded', 'true');
    fit();
    // Focus goes in, to the chosen radio, so that the arrow keys act at once.
    (list!.querySelector<HTMLInputElement>('input:checked') ?? list!.querySelector('input'))?.focus({
      preventScroll: true,
    });
  }
  function close(): void {
    panel!.hidden = true;
    button!.setAttribute('aria-expanded', 'false');
  }
  /** Closing for good reason puts focus back on the button, unless the reader has already moved it somewhere else. */
  function closeAndReturn(): void {
    const active = document.activeElement;
    // Where the click landed on something that takes focus (a link, a field), focus stays there; on the page itself
    // (which the browser focuses as a whole) it comes back to the button.
    const takes = active?.matches('a[href], button, input, select, textarea, summary, [contenteditable]') ?? false;
    const lost = !active || active === document.body || panel!.contains(active) || !takes;
    close();
    if (lost) button!.focus({ preventScroll: true });
  }

  window.addEventListener('resize', () => isOpen() && fit());
  button.addEventListener('click', () => (isOpen() ? closeAndReturn() : open()));
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen()) {
      event.preventDefault();
      close();
      button.focus({ preventScroll: true });
    }
  });
  document.addEventListener('click', (event) => {
    if (isOpen() && event.target instanceof Node && !root.contains(event.target)) closeAndReturn();
  });
  list.addEventListener('change', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.checked && isEffectId(target.value)) onPick(target.value);
  });

  return {
    choose(id) {
      const radio = radios.get(id);
      if (radio) radio.checked = true;
      button.textContent = `Effect: ${effectInfo(id).label}`;
      if (shown === id) fill(id);
      else renderSettings(id);
    },
    fail(id, reason) {
      const radio = radios.get(id);
      const why = reasons.get(id);
      if (!radio || !why) return;
      radio.disabled = true;
      if (shown === id) {
        shown = undefined;
        group.replaceChildren();
      }
      radio.setAttribute('aria-describedby', why.id);
      why.textContent = reason;
      why.hidden = false;
    },
    refresh(id) {
      if (shown === id) fill(id);
    },
    show(visible) {
      if (!visible && isOpen()) close();
      root.hidden = !visible;
    },
  };
}
