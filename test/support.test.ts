import { describe, expect, it } from 'vitest';
import { support } from '../src/canvas/support';

const all = { drawableCanvas: true, updateElementGeometry: true, gpu: true, queueDraw: true };

describe('support', () => {
  it('is ok when everything is there', () => {
    expect(support(all)).toEqual({ ok: true });
  });

  it('gives each missing piece its own plain reason', () => {
    const reasons = (Object.keys(all) as (keyof typeof all)[]).map((key) => {
      const result = support({ ...all, [key]: false });
      expect(result.ok).toBe(false);
      return result.ok ? '' : result.reason;
    });
    expect(new Set(reasons).size).toBe(4);
    for (const reason of reasons) {
      expect(reason.length).toBeGreaterThan(10);
      expect(reason).toMatch(/^[A-Z].*\.$/);
    }
  });

  it('names the first thing missing when several are', () => {
    const first = support({ ...all, drawableCanvas: false });
    const both = support({ ...all, drawableCanvas: false, gpu: false });
    expect(both).toEqual(first);
  });

  it('says what a visitor can read: no function names', () => {
    for (const key of Object.keys(all) as (keyof typeof all)[]) {
      const result = support({ ...all, [key]: false });
      if (!result.ok) expect(result.reason).not.toMatch(/drawElementImageToTexture|updateElementGeometry|GPUQueue/);
    }
  });
});
