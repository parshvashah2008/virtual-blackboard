/**
 * CanvasEngine
 * Owns pixel-space concerns shared by every drawing module:
 *  - keeping inkCanvas/overlayCanvas sized to the actual video resolution
 *    (not the CSS/window size) so strokes stay accurate at any zoom
 *  - converting MediaPipe's normalized [0..1] landmark coords (already
 *    mirror-corrected) into canvas pixel coordinates
 *  - compositing camera + all visible layers into one image for export
 */
class CanvasEngine {
  constructor(videoEl, inkCanvas, overlayCanvas, layerManager) {
    this.video = videoEl;
    this.inkCanvas = inkCanvas;
    this.overlayCanvas = overlayCanvas;
    this.inkCtx = inkCanvas.getContext('2d');
    this.overlayCtx = overlayCanvas.getContext('2d');
    this.layerManager = layerManager;
    this.width = 1280; this.height = 720;
  }

  resize(width, height) {
    this.width = width; this.height = height;
    for (const c of [this.inkCanvas, this.overlayCanvas]) {
      c.width = width; c.height = height;
    }
    this.layerManager.resizeAll(width, height);
  }

  /**
   * Normalized MediaPipe coords -> pixel coords. MediaPipe reads the raw
   * (unmirrored) video frame, but the feed is displayed mirrored via CSS,
   * so X is flipped here to line up drawing with what the user sees.
   */
  toPixel(norm) { return { x: (1 - norm.x) * this.width, y: norm.y * this.height }; }

  clearOverlay() { this.overlayCtx.clearRect(0, 0, this.width, this.height); }

  /** Redraws the composite ink canvas from every visible layer, in order. */
  recompositeInk() {
    this.inkCtx.clearRect(0, 0, this.width, this.height);
    for (const layer of this.layerManager.layers) {
      if (!layer.visible) continue;
      this.inkCtx.globalAlpha = 1;
      this.inkCtx.drawImage(layer.canvas, 0, 0);
    }
  }

  getCompositeCanvas() {
    const out = document.createElement('canvas');
    out.width = this.width; out.height = this.height;
    const ctx = out.getContext('2d');
    // Board background first (so exports look like a board, not a transparent PNG)
    ctx.fillStyle = '#14171a';
    ctx.fillRect(0, 0, this.width, this.height);
    // Camera frame, mirrored to match what's on screen
    ctx.save();
    ctx.translate(this.width, 0); ctx.scale(-1, 1);
    ctx.filter = 'brightness(0.72) saturate(0.85)';
    ctx.drawImage(this.video, 0, 0, this.width, this.height);
    ctx.restore();
    ctx.filter = 'none';
    for (const layer of this.layerManager.layers) {
      if (!layer.visible) continue;
      ctx.drawImage(layer.canvas, 0, 0);
    }
    return out;
  }

  compositeToDataURL(mime, quality) {
    return this.getCompositeCanvas().toDataURL(mime, quality);
  }
}
