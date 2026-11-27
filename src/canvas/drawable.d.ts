// The parts of HTML-in-Canvas and its WebGPU path that TypeScript's DOM and WebGPU types do not know yet. They are
// declared as the browser ships them (Chrome 158), and src/canvas/support.ts decides whether a browser has them.
interface HTMLCanvasElement {
  /** `drawable` when the canvas lays out its children and can draw them. */
  content?: string;
  /** Asks for a `paint` event, which fires when a drawable child's rendering has changed. */
  requestPaint(): void;
  /** Tells the browser where a drawn child sits on the canvas, so clicks, focus and accessibility line up. */
  updateElementGeometry(element: Element, geometry: { canvasTransform: DOMMatrix }): void;
}

interface GPUQueue {
  /** Copies a drawable child of a drawable canvas, as the browser has painted it, into a texture. */
  drawElementImageToTexture(
    source: { source: Element },
    destination: { texture: GPUTexture; size: { width: number; height: number } },
  ): void;
}

interface Element {
  /** Moves a node into this element keeping its focus, and its state; not every browser has it. */
  moveBefore?(node: Node, child: Node | null): void;
}
