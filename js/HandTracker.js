/**
 * HandTracker
 * Thin wrapper around MediaPipe Hands. Emits smoothed landmark sets (still
 * in MediaPipe's raw, unmirrored normalized coordinates — CanvasEngine.toPixel
 * is where the mirror flip happens) for up to two hands via a callback,
 * decoupling the rest of the app from the MediaPipe API shape.
 */
class HandTracker {
  constructor(videoEl, settings) {
    this.video = videoEl;
    this.settings = settings;
    this.onResults = null;
    this._smoothers = {}; // per-hand-index -> per-landmark smoothers {x,y}
    this._lastResultTime = 0;

    this.hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });
    this._applyOptions();
    this.hands.onResults((results) => this._handle(results));
  }

  _applyOptions() {
    this.hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: this.settings.get('detectionConfidence'),
      minTrackingConfidence: this.settings.get('trackingConfidence')
    });
  }

  refreshOptions() { this._applyOptions(); }

  async sendFrame() {
    await this.hands.send({ image: this.video });
  }

  _smoothLandmarks(handIndex, landmarks) {
    const alpha = 0.15 + this.settings.get('landmarkSmoothing') * 0.35; // more "smoothing" setting => less alpha => smoother
    const responsiveAlpha = Utilities.clamp(1.5 - alpha, 0.15, 0.9);
    if (!this._smoothers[handIndex]) {
      this._smoothers[handIndex] = landmarks.map(() => ({
        x: Utilities.makeSmoother(responsiveAlpha),
        y: Utilities.makeSmoother(responsiveAlpha),
        z: Utilities.makeSmoother(responsiveAlpha)
      }));
    }
    const s = this._smoothers[handIndex];
    return landmarks.map((lm, i) => ({
      x: s[i].x(lm.x), y: s[i].y(lm.y), z: s[i].z(lm.z || 0)
    }));
  }

  _handle(results) {
    this._lastResultTime = performance.now();
    const hands = [];
    if (results.multiHandLandmarks) {
      results.multiHandLandmarks.forEach((landmarks, i) => {
        const handedness = results.multiHandedness?.[i]?.label || 'Right';
        // MediaPipe reports handedness assuming an unmirrored feed; since we
        // mirror the video visually, flip the label so "Left"/"Right" match
        // what the user sees on screen.
        const displayHandedness = handedness === 'Left' ? 'Right' : 'Left';
        hands.push({
          index: i,
          handedness: displayHandedness,
          landmarks: this._smoothLandmarks(i, landmarks)
        });
      });
    }
    // Drop stale smoothers for hands no longer present so re-detection
    // doesn't inherit a frozen filter state.
    Object.keys(this._smoothers).forEach(k => { if (!hands[k]) delete this._smoothers[k]; });
    if (this.onResults) this.onResults(hands);
  }
}

/** Landmark index constants for readability elsewhere. */
HandTracker.LM = {
  WRIST: 0,
  THUMB_TIP: 4, THUMB_IP: 3,
  INDEX_TIP: 8, INDEX_PIP: 6, INDEX_MCP: 5,
  MIDDLE_TIP: 12, MIDDLE_PIP: 10, MIDDLE_MCP: 9,
  RING_TIP: 16, RING_PIP: 14, RING_MCP: 13,
  PINKY_TIP: 20, PINKY_PIP: 18, PINKY_MCP: 17
};
