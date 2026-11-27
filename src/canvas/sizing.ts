// The canvas grid's size, in device pixels, from what the browser reports. The device-pixel box is exact on a real
// screen but under an emulated pixel ratio Chrome reports CSS pixels there, so it is believed only where it agrees
// with css size times ratio; otherwise a blurred or half-size grid would result. Each side stays within the GPU's limit.

export class GridSizeError extends Error {
  override name = 'GridSizeError';
}

export interface GridInput {
  cssWidth: number;
  cssHeight: number;
  devicePixelRatio: number;
  deviceBox?: { inline: number; block: number };
  /** The GPU's largest texture side. */
  maxSide: number;
}

export function gridSize(input: GridInput): { width: number; height: number; by: 'device-pixel box' | 'pixel ratio' } {
  const { cssWidth, cssHeight, devicePixelRatio, deviceBox, maxSide } = input;
  for (const [what, value] of [
    ['cssWidth', cssWidth],
    ['cssHeight', cssHeight],
    ['devicePixelRatio', devicePixelRatio],
    ['maxSide', maxSide],
  ] as const) {
    if (!Number.isFinite(value)) throw new GridSizeError(`${what} must be a finite number, not ${value}`);
  }
  const byRatio = { width: Math.round(cssWidth * devicePixelRatio), height: Math.round(cssHeight * devicePixelRatio) };
  const exact =
    deviceBox !== undefined &&
    Math.abs(deviceBox.inline - byRatio.width) <= 1 &&
    Math.abs(deviceBox.block - byRatio.height) <= 1;
  const chosen = exact ? { width: deviceBox.inline, height: deviceBox.block } : byRatio;
  const clamp = (side: number) => Math.min(Math.max(1, Math.round(side)), Math.max(1, maxSide));
  return { width: clamp(chosen.width), height: clamp(chosen.height), by: exact ? 'device-pixel box' : 'pixel ratio' };
}
