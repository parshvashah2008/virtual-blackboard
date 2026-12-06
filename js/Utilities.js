/**
 * Utilities
 * Small, dependency-free helper functions shared across modules.
 */
const Utilities = {
  clamp(v, min, max) { return Math.max(min, Math.min(max, v)); },

  lerp(a, b, t) { return a + (b - a) * t; },

  dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); },

  uid() { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`; },

  hexToRgb(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return m ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) } : { r: 244, g: 242, b: 234 };
  },

  rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(x => Utilities.clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');
  },

  hsvToRgb(h, s, v) {
    // h,s,v in [0,1]
    let r, g, b;
    const i = Math.floor(h * 6);
    const f = h * 6 - i;
    const p = v * (1 - s);
    const q = v * (1 - f * s);
    const t = v * (1 - (1 - f) * s);
    switch (i % 6) {
      case 0: r = v; g = t; b = p; break;
      case 1: r = q; g = v; b = p; break;
      case 2: r = p; g = v; b = t; break;
      case 3: r = p; g = q; b = v; break;
      case 4: r = t; g = p; b = v; break;
      case 5: r = v; g = p; b = q; break;
    }
    return { r: r * 255, g: g * 255, b: b * 255 };
  },

  /**
   * One-Euro-ish exponential smoothing filter for a single scalar stream.
   * Cheap alternative to a full One-Euro filter; tuned via `alpha` (0..1),
   * where higher alpha = more responsive / less smooth.
   */
  makeSmoother(alpha = 0.5) {
    let prev = null;
    return function smooth(value) {
      if (prev === null) { prev = value; return value; }
      prev = prev + alpha * (value - prev);
      return prev;
    };
  },

  downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },

  downloadDataUrl(dataUrl, filename) {
    const a = document.createElement('a');
    a.href = dataUrl; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
  },

  throttle(fn, ms) {
    let last = 0, timer = null;
    return (...args) => {
      const now = performance.now();
      if (now - last >= ms) { last = now; fn(...args); }
      else {
        clearTimeout(timer);
        timer = setTimeout(() => { last = performance.now(); fn(...args); }, ms - (now - last));
      }
    };
  }
};
