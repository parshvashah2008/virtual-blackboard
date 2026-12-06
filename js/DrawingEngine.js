/**
 * DrawingEngine
 * Builds and commits freehand strokes (pen/brush/highlighter/pencil/chalk/
 * neon/watercolor) and placed text. Static `renderStroke`/`renderText` are
 * used both for live preview and for rebuilding a layer from its scene
 * (undo/redo, resize, project load), so a stroke always looks identical
 * however it's (re)rendered.
 *
 * Smoothing strategy: rather than smoothing at render time (which would
 * make replays differ from what was drawn), incoming points are smoothed
 * as they arrive using a running weighted average — the "Smoothness"
 * slider controls how much a new point is pulled toward the running
 * average versus the raw fingertip position.
 */
class DrawingEngine {
  constructor(layerManager, history) {
    this.layerManager = layerManager;
    this.history = history;
    this.activeStroke = null;
    this.eraseSnapshot = null; // { layer, before: ImageData }
  }

  // ---------------- Freehand strokes ----------------

  beginStroke(pointPx, style) {
    const layer = this.layerManager.activeLayer;
    if (!layer || layer.locked) return;
    this.activeStroke = {
      type: 'stroke',
      points: [pointPx],
      color: style.color,
      width: style.width,
      opacity: style.opacity,
      brushType: style.brushType,
      smoothness: style.smoothness,
      seed: Math.random() * 1000
    };
  }

  extendStroke(pointPx) {
    if (!this.activeStroke) return;
    const pts = this.activeStroke.points;
    const last = pts[pts.length - 1];
    const s = this.activeStroke.smoothness; // 0..1
    const smoothed = {
      x: Utilities.lerp(pointPx.x, last.x, s * 0.75),
      y: Utilities.lerp(pointPx.y, last.y, s * 0.75)
    };
    if (Utilities.dist(last, smoothed) < 0.6) return; // drop micro-jitter points
    pts.push(smoothed);

    // Live incremental render for responsiveness; full redraw happens on commit.
    const layer = this.layerManager.activeLayer;
    if (layer) DrawingEngine._renderSegment(layer.ctx, this.activeStroke, pts.length - 2);
  }

  endStroke() {
    if (!this.activeStroke) return;
    const layer = this.layerManager.activeLayer;
    const stroke = this.activeStroke;
    this.activeStroke = null;
    if (!layer || stroke.points.length < 2) return;

    this.history.push({
      do: () => { layer.scene.push(stroke); this.layerManager.renderLayerFromScene(layer); },
      undo: () => { const i = layer.scene.indexOf(stroke); if (i >= 0) layer.scene.splice(i, 1); this.layerManager.renderLayerFromScene(layer); }
    });
  }

  cancelStroke() { this.activeStroke = null; }

  static renderStroke(ctx, stroke) {
    ctx.save();
    for (let i = 1; i < stroke.points.length; i++) DrawingEngine._renderSegment(ctx, stroke, i - 1);
    ctx.restore();
  }

  static _renderSegment(ctx, stroke, i) {
    const a = stroke.points[i], b = stroke.points[i + 1];
    if (!a || !b) return;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.globalAlpha = stroke.opacity;

    switch (stroke.brushType) {
      case 'marker':
        ctx.lineWidth = stroke.width * 1.4;
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = Math.min(1, stroke.opacity * 1.1);
        break;
      case 'highlighter':
        ctx.lineWidth = stroke.width * 2.2;
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = stroke.opacity * 0.45;
        break;
      case 'chalk': {
        ctx.lineWidth = stroke.width * 0.8;
        ctx.globalAlpha = stroke.opacity * 0.8;
        // Textured look: a few jittered offset passes, seeded per-stroke so
        // re-renders (undo/redo, reload) stay visually identical.
        const rnd = DrawingEngine._seededRandom(stroke.seed + i);
        for (let p = 0; p < 3; p++) {
          const jitter = 1.2;
          ctx.beginPath();
          ctx.moveTo(a.x + (rnd() - 0.5) * jitter, a.y + (rnd() - 0.5) * jitter);
          ctx.lineTo(b.x + (rnd() - 0.5) * jitter, b.y + (rnd() - 0.5) * jitter);
          ctx.globalAlpha = stroke.opacity * (0.25 + rnd() * 0.3);
          ctx.stroke();
        }
        ctx.restore();
        return;
      }
      case 'pencil':
        ctx.lineWidth = Math.max(1, stroke.width * 0.35);
        ctx.globalAlpha = stroke.opacity * 0.7;
        break;
      case 'neon':
        ctx.lineWidth = stroke.width * 0.6;
        ctx.shadowColor = stroke.color;
        ctx.shadowBlur = stroke.width * 1.8;
        break;
      case 'watercolor': {
        ctx.lineWidth = stroke.width * 1.6;
        ctx.globalAlpha = stroke.opacity * 0.18;
        ctx.filter = 'blur(1.5px)';
        for (let p = 0; p < 3; p++) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        ctx.restore();
        return;
      }
      default: // 'normal'
        ctx.lineWidth = stroke.width;
    }

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    if (stroke.brushType === 'neon') {
      // Bright inner core on top of the glow pass above.
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = stroke.opacity * 0.9;
      ctx.lineWidth = Math.max(1, stroke.width * 0.22);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.restore();
  }

  static _seededRandom(seed) {
    let s = seed % 2147483647; if (s <= 0) s += 2147483646;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }

  // ---------------- Eraser ----------------

  beginErase() {
    const layer = this.layerManager.activeLayer;
    if (!layer || layer.locked) return;
    this.eraseSnapshot = { layer, before: layer.ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height) };
  }

  eraseAt(pointPx, radius) {
    const layer = this.layerManager.activeLayer;
    if (!layer || layer.locked) return;
    const ctx = layer.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(pointPx.x, pointPx.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  endErase() {
    if (!this.eraseSnapshot) return;
    const { layer, before } = this.eraseSnapshot;
    this.eraseSnapshot = null;
    const after = layer.ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
    this.history.push({
      do: () => layer.ctx.putImageData(after, 0, 0),
      undo: () => layer.ctx.putImageData(before, 0, 0)
    });
  }

  // ---------------- Text ----------------

  placeText(pointPx, textStyle) {
    const layer = this.layerManager.activeLayer;
    if (!layer || layer.locked || !textStyle.text.trim()) return;
    const obj = { type: 'text', x: pointPx.x, y: pointPx.y, ...textStyle };
    this.history.push({
      do: () => { layer.scene.push(obj); this.layerManager.renderLayerFromScene(layer); },
      undo: () => { const i = layer.scene.indexOf(obj); if (i >= 0) layer.scene.splice(i, 1); this.layerManager.renderLayerFromScene(layer); }
    });
  }

  static renderText(ctx, t) {
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate((t.rotation || 0) * Math.PI / 180);
    const weight = t.bold ? '700' : '400';
    const style = t.italic ? 'italic' : 'normal';
    ctx.font = `${style} ${weight} ${t.size}px ${t.font}`;
    ctx.fillStyle = t.color;
    ctx.textBaseline = 'middle';
    ctx.fillText(t.text, 0, 0);
    if (t.underline) {
      const w = ctx.measureText(t.text).width;
      ctx.strokeStyle = t.color;
      ctx.lineWidth = Math.max(1, t.size * 0.05);
      ctx.beginPath(); ctx.moveTo(0, t.size * 0.35); ctx.lineTo(w, t.size * 0.35); ctx.stroke();
    }
    ctx.restore();
  }
}
