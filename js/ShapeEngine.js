/**
 * ShapeEngine
 * Two-point shapes (rectangle/circle/ellipse/triangle/line/arrow) are
 * defined by a start point (gesture/click-down) and a live-updating end
 * point (gesture/click-drag), same interaction model as DrawingEngine's
 * strokes. Polygon is the exception: each tap/click adds a vertex and
 * either an explicit "close" action or the Enter key commits it.
 */
class ShapeEngine {
  constructor(layerManager, history) {
    this.layerManager = layerManager;
    this.history = history;
    this.active = null; // in-progress shape
  }

  begin(shapeType, pointPx, style) {
    const layer = this.layerManager.activeLayer;
    if (!layer || layer.locked) return;
    if (shapeType === 'polygon') {
      if (!this.active || this.active.shape !== 'polygon') {
        this.active = { type: 'shape', shape: 'polygon', points: [pointPx], color: style.color, width: style.width, opacity: style.opacity, fill: style.fill };
      } else {
        this.active.points.push(pointPx);
      }
      return;
    }
    this.active = { type: 'shape', shape: shapeType, x1: pointPx.x, y1: pointPx.y, x2: pointPx.x, y2: pointPx.y, color: style.color, width: style.width, opacity: style.opacity, fill: style.fill };
  }

  update(pointPx) {
    if (!this.active || this.active.shape === 'polygon') return;
    this.active.x2 = pointPx.x; this.active.y2 = pointPx.y;
  }

  /** Renders the in-progress shape to the overlay (never touches the layer canvas until commit). */
  renderPreview(overlayCtx) {
    if (!this.active) return;
    ShapeEngine.renderShape(overlayCtx, this.active, true);
  }

  commit() {
    if (!this.active || this.active.shape === 'polygon') return; // polygon commits via commitPolygon()
    const layer = this.layerManager.activeLayer;
    const shape = this.active;
    this.active = null;
    if (!layer) return;
    if (Utilities.dist({ x: shape.x1, y: shape.y1 }, { x: shape.x2, y: shape.y2 }) < 3) return; // ignore accidental taps
    this.history.push({
      do: () => { layer.scene.push(shape); this.layerManager.renderLayerFromScene(layer); },
      undo: () => { const i = layer.scene.indexOf(shape); if (i >= 0) layer.scene.splice(i, 1); this.layerManager.renderLayerFromScene(layer); }
    });
  }

  commitPolygon() {
    if (!this.active || this.active.shape !== 'polygon' || this.active.points.length < 3) { this.active = null; return; }
    const layer = this.layerManager.activeLayer;
    const shape = this.active;
    this.active = null;
    if (!layer) return;
    this.history.push({
      do: () => { layer.scene.push(shape); this.layerManager.renderLayerFromScene(layer); },
      undo: () => { const i = layer.scene.indexOf(shape); if (i >= 0) layer.scene.splice(i, 1); this.layerManager.renderLayerFromScene(layer); }
    });
  }

  cancel() { this.active = null; }

  static renderShape(ctx, s, isPreview = false) {
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.globalAlpha = s.opacity;
    ctx.setLineDash(isPreview ? [8, 6] : []);
    ctx.beginPath();
    switch (s.shape) {
      case 'rectangle':
        ctx.rect(Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1));
        break;
      case 'circle': {
        const r = Utilities.dist({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 });
        ctx.arc(s.x1, s.y1, r, 0, Math.PI * 2);
        break;
      }
      case 'ellipse':
        ctx.ellipse((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2, Math.abs(s.x2 - s.x1) / 2, Math.abs(s.y2 - s.y1) / 2, 0, 0, Math.PI * 2);
        break;
      case 'triangle':
        ctx.moveTo(s.x1, s.y2); ctx.lineTo((s.x1 + s.x2) / 2, s.y1); ctx.lineTo(s.x2, s.y2); ctx.closePath();
        break;
      case 'line':
        ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2);
        break;
      case 'arrow': {
        ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2);
        const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
        const headLen = 10 + s.width;
        ctx.lineTo(s.x2 - headLen * Math.cos(angle - Math.PI / 6), s.y2 - headLen * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(s.x2, s.y2);
        ctx.lineTo(s.x2 - headLen * Math.cos(angle + Math.PI / 6), s.y2 - headLen * Math.sin(angle + Math.PI / 6));
        break;
      }
      case 'polygon':
        s.points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
        if (!isPreview) ctx.closePath();
        break;
    }
    if (s.fill && s.shape !== 'line' && s.shape !== 'arrow') { ctx.globalAlpha = s.opacity * 0.15; ctx.fill(); ctx.globalAlpha = s.opacity; }
    ctx.stroke();
    // Vertex handles while building a polygon, for legibility.
    if (isPreview && s.shape === 'polygon') {
      ctx.setLineDash([]);
      s.points.forEach(p => { ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); });
    }
    ctx.restore();
  }
}
