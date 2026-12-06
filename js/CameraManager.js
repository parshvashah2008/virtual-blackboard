/**
 * CameraManager
 * Owns the <video> element and the raw MediaStream. Responsible for:
 *  - requesting getUserMedia at the configured resolution
 *  - detecting a lost/frozen feed and attempting recovery
 *  - exposing the current video frame size so other modules can size
 *    their canvases to match, regardless of window size
 */
class CameraManager {
  constructor(videoEl, settings, { onLost, onRestored } = {}) {
    this.video = videoEl;
    this.settings = settings;
    this.stream = null;
    this.onLost = onLost || (() => {});
    this.onRestored = onRestored || (() => {});
    this._watchdog = null;
    this._lastFrameTime = 0;
    this._lost = false;
  }

  async start() {
    const [w, h] = this.settings.get('camResolution').split('x').map(Number);
    const constraints = {
      audio: false,
      video: {
        width: { ideal: w }, height: { ideal: h },
        frameRate: { ideal: this.settings.get('targetFps') },
        facingMode: 'user'
      }
    };
    this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.video.srcObject = this.stream;
    await new Promise(res => { this.video.onloadedmetadata = () => { this.video.play(); res(); }; });
    this._startWatchdog();
    return { width: this.video.videoWidth, height: this.video.videoHeight };
  }

  async restart() {
    this.stop();
    return this.start();
  }

  stop() {
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
    if (this._watchdog) clearInterval(this._watchdog);
  }

  get width() { return this.video.videoWidth || 1280; }
  get height() { return this.video.videoHeight || 720; }

  markFrameReceived() { this._lastFrameTime = performance.now(); if (this._lost) { this._lost = false; this.onRestored(); } }

  /** Polls for stalled video (e.g. USB webcam unplugged) and tries to recover. */
  _startWatchdog() {
    this._lastFrameTime = performance.now();
    this._watchdog = setInterval(async () => {
      const stalled = performance.now() - this._lastFrameTime > 2500;
      const trackEnded = this.stream && this.stream.getVideoTracks().every(t => t.readyState === 'ended');
      if ((stalled || trackEnded) && !this._lost) {
        this._lost = true;
        this.onLost();
        try { await this.restart(); } catch (e) { /* will retry on next tick */ }
      }
    }, 1500);
  }
}
