// Holds each plan's state line to the four forms in the guardrails kit's checks/plans.md, so that a plan which has
// gone stale or been misspelt is caught by the quick check and not by whoever next reads it. Only the line is held
// here; the boxes are not.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FORMS = [
  /^agreed \d{4}-\d{2}-\d{2}\.?$/,
  /^building, part \d+ of \d+\.?$/,
  /^landed on \S+ at [0-9a-f]{7,40}, \d{4}-\d{2}-\d{2}\.?$/,
  /^parked, \S.*$/,
];

/** The state line of a plan: the first non-blank line under its `# ` title, if it begins with `State:`. */
export function stateLine(markdown: string): string | undefined {
  const lines = markdown.split('\n');
  const title = lines.findIndex((l) => l.startsWith('# '));
  if (title < 0) return undefined;
  const first = lines.slice(title + 1).find((l) => l.trim() !== '');
  return first?.startsWith('State:') ? first.slice('State:'.length).trim() : undefined;
}

export function isValidState(state: string): boolean {
  return FORMS.some((form) => form.test(state));
}

describe('state line forms', () => {
  it.each([
    'agreed 2026-11-27.',
    'agreed 2026-11-27',
    'building, part 3 of 7.',
    'landed on main at 1a2b3c4, 2026-10-18.',
    'parked, waiting on the renderer’s next release.',
  ])('accepts %s', (state) => {
    expect(isValidState(state)).toBe(true);
  });

  it.each([
    'aggreed 2026-11-27.',
    'agreed soon.',
    'building, part 3.',
    'landed on main, 2026-10-18.',
    'parked',
    'done',
  ])('refuses %s', (state) => {
    expect(isValidState(state)).toBe(false);
  });

  it('reads the line under the title, past blank lines', () => {
    expect(stateLine('# A plan\n\nState: building, part 1 of 2.\n\n## Context')).toBe('building, part 1 of 2.');
  });

  it('reads nothing where the first line under the title is something else', () => {
    expect(stateLine('# A plan\n\nContext first.\nState: agreed 2026-11-27.')).toBeUndefined();
  });
});

describe('the plans in this project', () => {
  const dir = join(import.meta.dirname, '..', 'plans');
  const files = readdirSync(dir).filter((f) => f.endsWith('.md'));

  it.each(files)('%s has a state line in one of the four forms, or none', (file) => {
    const state = stateLine(readFileSync(join(dir, file), 'utf8'));
    if (state === undefined) return;
    expect(isValidState(state), `${file}: "State: ${state}"`).toBe(true);
  });
});
