/**
 * StorageManager
 * Handles everything that leaves or enters the app as a file:
 *  - PNG / JPG raster export (native canvas API)
 *  - SVG vector export (re-serializes the scene's strokes/shapes/text)
 *  - Minimal single-image PDF export (no external library — a small,
 *    hand-rolled PDF writer that embeds the board as a JPEG XObject)
 *  - Editable project JSON (scene + layers + settings) via download/open,
 *    plus an autosave copy in localStorage
 */
class StorageManager {
  constructor(canvasEngine, layerManager, settings) {
    this.canvasEngine = canvasEngine;
    this.layerManager = layerManager;
    this.settings = settings;
    this.AUTOSAVE_KEY = 'vab-autosave-project';
  }

  // ---------- Raster export ----------
  exportPNG() {
    const url = this.canvasEngine.compositeToDataURL('image/png');
    Utilities.downloadDataUrl(url, `blackboard-${Date.now()}.png`);
  }

  exportJPG() {
    const url = this.canvasEngine.compositeToDataURL('image/jpeg', 0.92);
    Utilities.downloadDataUrl(url, `blackboard-${Date.now()}.jpg`);
  }

  screenshot() { this.exportPNG(); }

  // ---------- Vector export ----------
  exportSVG(scene, width, height) {
    const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    let body = '';
    for (const obj of scene) {
      if (obj.type === 'stroke') {
        const d = obj.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
        body += `<path d="${d}" fill="none" stroke="${obj.color}" stroke-width="${obj.width}" `
          + `stroke-opacity="${obj.opacity}" stroke-linecap="round" stroke-linejoin="round"/>\n`;
      } else if (obj.type === 'shape') {
        body += this._shapeToSvg(obj);
      } else if (obj.type === 'text') {
        const style = `font-family:${esc(obj.font)};font-size:${obj.size}px;font-weight:${obj.bold ? 'bold' : 'normal'};font-style:${obj.italic ? 'italic' : 'normal'};`;
        body += `<text x="${obj.x}" y="${obj.y}" fill="${obj.color}" style="${style}" `
          + `transform="rotate(${obj.rotation} ${obj.x} ${obj.y})" text-decoration="${obj.underline ? 'underline' : 'none'}">${esc(obj.text)}</text>\n`;
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n`
      + `<rect width="100%" height="100%" fill="#14171a"/>\n${body}</svg>`;
    Utilities.downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `blackboard-${Date.now()}.svg`);
  }

  _shapeToSvg(s) {
    const c = `stroke="${s.color}" stroke-width="${s.width}" fill="${s.fill ? s.color : 'none'}" fill-opacity="0.15" stroke-opacity="${s.opacity}"`;
    switch (s.shape) {
      case 'rectangle': return `<rect x="${Math.min(s.x1, s.x2)}" y="${Math.min(s.y1, s.y2)}" width="${Math.abs(s.x2 - s.x1)}" height="${Math.abs(s.y2 - s.y1)}" ${c}/>\n`;
      case 'circle': { const r = Utilities.dist({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }); return `<circle cx="${s.x1}" cy="${s.y1}" r="${r}" ${c}/>\n`; }
      case 'ellipse': return `<ellipse cx="${(s.x1 + s.x2) / 2}" cy="${(s.y1 + s.y2) / 2}" rx="${Math.abs(s.x2 - s.x1) / 2}" ry="${Math.abs(s.y2 - s.y1) / 2}" ${c}/>\n`;
      case 'line': case 'arrow': return `<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" ${c}/>\n`;
      case 'triangle': {
        const pts = `${s.x1},${s.y2} ${(s.x1 + s.x2) / 2},${s.y1} ${s.x2},${s.y2}`;
        return `<polygon points="${pts}" ${c}/>\n`;
      }
      case 'polygon': return `<polygon points="${s.points.map(p => `${p.x},${p.y}`).join(' ')}" ${c}/>\n`;
      default: return '';
    }
  }

  // ---------- Minimal single-image PDF (no dependency) ----------
  exportPDF() {
    const canvas = this.canvasEngine.getCompositeCanvas();
    const w = canvas.width, h = canvas.height;
    canvas.toBlob(blob => {
      const reader = new FileReader();
      reader.onload = () => this._buildPdf(new Uint8Array(reader.result), w, h);
      reader.readAsArrayBuffer(blob);
    }, 'image/jpeg', 0.92);
  }

  _buildPdf(jpegBytes, w, h) {
    // A hand-written PDF with one page whose content stream just paints a
    // full-page JPEG XObject. Valid minimal PDF structure — no external lib.
    const enc = new TextEncoder();
    const parts = [];
    const offsets = [];
    let pos = 0;
    const push = (str) => {
      const bytes = typeof str === 'string' ? enc.encode(str) : str;
      parts.push(bytes); pos += bytes.length;
    };

    push('%PDF-1.4\n');

    offsets[1] = pos; push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    offsets[2] = pos; push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
    offsets[3] = pos; push(`3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Im0 4 0 R >> >> /MediaBox [0 0 ${w} ${h}] /Contents 5 0 R >>\nendobj\n`);
    offsets[4] = pos; push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);
    push(jpegBytes); push('\nendstream\nendobj\n');
    const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    offsets[5] = pos; push(`5 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);

    const xrefStart = pos;
    push(`xref\n0 6\n0000000000 65535 f \n`);
    for (let i = 1; i <= 5; i++) push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

    const total = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(total);
    let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    Utilities.downloadBlob(new Blob([out], { type: 'application/pdf' }), `blackboard-${Date.now()}.pdf`);
  }

  // ---------- Editable project (JSON) ----------
  serializeProject() {
    return JSON.stringify({
      version: 1,
      savedAt: new Date().toISOString(),
      layers: this.layerManager.serialize(),
      settings: this.settings.values
    });
  }

  saveProjectToFile() {
    const json = this.serializeProject();
    Utilities.downloadBlob(new Blob([json], { type: 'application/json' }), `blackboard-project-${Date.now()}.json`);
    localStorage.setItem(this.AUTOSAVE_KEY, json);
  }

  autosave() {
    try { localStorage.setItem(this.AUTOSAVE_KEY, this.serializeProject()); } catch (e) { /* quota exceeded — ignore */ }
  }

  loadAutosave() {
    const json = localStorage.getItem(this.AUTOSAVE_KEY);
    return json ? JSON.parse(json) : null;
  }

  loadProjectFromFile(file, callback) {
    const reader = new FileReader();
    reader.onload = () => {
      try { callback(JSON.parse(reader.result)); }
      catch (e) { console.error('Invalid project file', e); alert('That file could not be read as a blackboard project.'); }
    };
    reader.readAsText(file);
  }
}
