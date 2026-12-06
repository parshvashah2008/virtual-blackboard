/**
 * SettingsManager
 * Single source of truth for user-tunable settings. Persists to
 * localStorage so preferences survive a reload. Other modules subscribe
 * via `.on(key, cb)` instead of polling.
 */
class SettingsManager {
  constructor() {
    this.defaults = {
      camResolution: '1280x720',
      targetFps: 30,
      detectionConfidence: 0.5,
      trackingConfidence: 0.5,
      gestureSensitivity: 0.5,
      landmarkSmoothing: 0.5,
      leftHanded: false,
      showLandmarks: false,
      highContrast: false,
      largeIcons: false,
      toolbarPosition: 'left',
      theme: 'dark',
      drawGesture: 'index' // 'index' | 'thumbIndex'
    };
    const saved = JSON.parse(localStorage.getItem('vab-settings') || '{}');
    this.values = { ...this.defaults, ...saved };
    this.listeners = {};
  }

  get(key) { return this.values[key]; }

  set(key, value) {
    this.values[key] = value;
    localStorage.setItem('vab-settings', JSON.stringify(this.values));
    (this.listeners[key] || []).forEach(cb => cb(value));
  }

  on(key, cb) {
    (this.listeners[key] = this.listeners[key] || []).push(cb);
  }

  /** Wipes any saved overrides and notifies every subscriber of the default value. */
  resetToDefaults() {
    this.values = { ...this.defaults };
    localStorage.setItem('vab-settings', JSON.stringify(this.values));
    Object.keys(this.listeners).forEach(key => {
      (this.listeners[key] || []).forEach(cb => cb(this.values[key]));
    });
  }
}
