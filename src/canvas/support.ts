// What the browser has of the two features the effects need, and, where something is missing, a reason a visitor
// can read. The page stays the plain page in each case, so the reason is all the visitor is told.

export interface Has {
  drawableCanvas: boolean;
  updateElementGeometry: boolean;
  gpu: boolean;
  queueDraw: boolean;
}

export function support(has: Has): { ok: true } | { ok: false; reason: string } {
  if (!has.drawableCanvas) return { ok: false, reason: 'This browser cannot draw a web page into a canvas.' };
  if (!has.updateElementGeometry) {
    return { ok: false, reason: 'This browser cannot keep a page that is drawn into a canvas clickable.' };
  }
  if (!has.gpu) return { ok: false, reason: 'This browser has no WebGPU, which draws the effects.' };
  if (!has.queueDraw) return { ok: false, reason: 'This browser cannot hand a web page to WebGPU.' };
  return { ok: true };
}

/**
 * Reads the real browser. It is the only function here that touches globals, so it is not unit tested: the smoke
 * specs run it in Chrome, and `support` above holds the decision.
 */
export function probe(): Parameters<typeof support>[0] {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('content', 'drawable');
  return {
    drawableCanvas: (canvas as HTMLCanvasElement & { content?: string }).content === 'drawable',
    updateElementGeometry: 'updateElementGeometry' in HTMLCanvasElement.prototype,
    gpu: 'gpu' in navigator && Boolean(navigator.gpu),
    queueDraw: typeof GPUQueue !== 'undefined' && 'drawElementImageToTexture' in GPUQueue.prototype,
  };
}
