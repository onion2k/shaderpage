// The effect menu: a disclosure button that opens a panel of native radio buttons, one for each effect. The radios are
// made here from the catalog, so that with no script the page has no menu at all. Arrow keys are the radios' own;
// Escape and a click outside close the panel, and focus goes back to the button. This file touches the menu's
// elements and nothing else; what a choice does is main.ts's.
import { EFFECTS, effectInfo, isEffectId, type EffectId } from './effects/catalog';

export interface Menu {
  /** Shows which effect is chosen: the radio and the button's words. */
  choose(id: EffectId): void;
  /** Disables an effect's radio and says why beside it. */
  fail(id: EffectId, reason: string): void;
  /** Shown or hidden as a whole; hiding closes the panel. */
  show(visible: boolean): void;
}

export function createMenu(onPick: (id: EffectId) => void): Menu | null {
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
    },
    fail(id, reason) {
      const radio = radios.get(id);
      const why = reasons.get(id);
      if (!radio || !why) return;
      radio.disabled = true;
      radio.setAttribute('aria-describedby', why.id);
      why.textContent = reason;
      why.hidden = false;
    },
    show(visible) {
      if (!visible && isOpen()) close();
      root.hidden = !visible;
    },
  };
}
