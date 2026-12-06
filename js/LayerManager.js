/**
 * LayerManager
 * Each layer pairs an off-screen <canvas> (the rendered pixels) with a
 * `scene` array of vector objects (strokes/shapes/text) that produced
 * those pixels. The vector scene is what makes undo/redo, SVG export,
 * and project reload possible; the canvas is a rendering cache of it
 * (rebuilt with `renderLayerFromScene` whenever the scene changes).
 */
class LayerManager {
  constructor(onChange) {
    this.layers = [];
    this.activeLayerId = null;
    this.onChange = onChange || (() => {});
    this.width = 1280; this.height = 720;
    this.addLayer('Layer 1');
  }

  get activeLayer() { return this.layers.find(l => l.id === this.activeLayerId); }

  addLayer(name) {
    const canvas = document.createElement('canvas');
    canvas.width = this.width; canvas.height = this.height;
    const layer = {
      id: Utilities.uid(), name: name || `Layer ${this.layers.length + 1}`,
      visible: true, locked: false, canvas, ctx: canvas.getContext('2d'), scene: []
    };
    this.layers.push(layer);
    this.activeLayerId = layer.id;
    this.onChange();
    return layer;
  }

  removeLayer(id) {
    if (this.layers.length <= 1) return; // always keep at least one layer
    this.layers = this.layers.filter(l => l.id !== id);
    if (this.activeLayerId === id) this.activeLayerId = this.layers[this.layers.length - 1].id;
    this.onChange();
  }

  duplicateLayer(id) {
    const src = this.layers.find(l => l.id === id);
    if (!src) return;
    const copy = this.addLayer(`${src.name} copy`);
    copy.scene = JSON.parse(JSON.stringify(src.scene));
    this.renderLayerFromScene(copy);
    this.onChange();
  }

  mergeDown(id) {
    const idx = this.layers.findIndex(l => l.id === id);
    if (idx <= 0) return;
    const upper = this.layers[idx], lower = this.layers[idx - 1];
    lower.scene.push(...upper.scene);
    this.renderLayerFromScene(lower);
    this.layers.splice(idx, 1);
    if (this.activeLayerId === upper.id) this.activeLayerId = lower.id;
    this.onChange();
  }

  toggleVisible(id) { const l = this.layers.find(x => x.id === id); if (l) { l.visible = !l.visible; this.onChange(); } }
  toggleLock(id) { const l = this.layers.find(x => x.id === id); if (l) { l.locked = !l.locked; this.onChange(); } }
  setActive(id) { if (this.layers.some(l => l.id === id)) { this.activeLayerId = id; this.onChange(); } }

  resizeAll(width, height) {
    this.width = width; this.height = height;
    for (const layer of this.layers) {
      layer.canvas.width = width; layer.canvas.height = height;
      this.renderLayerFromScene(layer);
    }
  }

  /** Full rebuild of a layer's canvas from its vector scene (used after undo/redo/resize/load). */
  renderLayerFromScene(layer) {
    const ctx = layer.ctx;
    ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
    for (const obj of layer.scene) {
      if (obj.type === 'stroke') DrawingEngine.renderStroke(ctx, obj);
      else if (obj.type === 'shape') ShapeEngine.renderShape(ctx, obj);
      else if (obj.type === 'text') DrawingEngine.renderText(ctx, obj);
    }
  }

  serialize() {
    return this.layers.map(l => ({ id: l.id, name: l.name, visible: l.visible, locked: l.locked, scene: l.scene }));
  }

  loadFromSerialized(data) {
    this.layers = data.map(d => {
      const canvas = document.createElement('canvas');
      canvas.width = this.width; canvas.height = this.height;
      const layer = { id: d.id || Utilities.uid(), name: d.name, visible: d.visible !== false, locked: !!d.locked, canvas, ctx: canvas.getContext('2d'), scene: d.scene || [] };
      this.renderLayerFromScene(layer);
      return layer;
    });
    if (!this.layers.length) this.addLayer('Layer 1');
    this.activeLayerId = this.layers[this.layers.length - 1].id;
    this.onChange();
  }
}
