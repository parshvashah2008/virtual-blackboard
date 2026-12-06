/**
 * GestureRecognizer
 * Turns raw 21-point hand landmarks into the semantic gestures the
 * blackboard cares about. Kept separate from HandTracker so gesture
 * definitions can be remapped (see SettingsManager.drawGesture) without
 * touching the tracking/filtering code, and separate from DrawingEngine
 * so drawing code never has to reason about finger geometry.
 *
 * Recognized gestures per hand:
 *   'draw'    - index finger extended alone (or thumb+index pinch, if remapped)
 *   'select'  - index + middle extended (a "peace sign")
 *   'erase'   - closed fist
 *   'openPalm'- all five fingers extended (held 2s => clear-board confirm)
 *   'pinch'   - thumb tip and index tip close together (used for shape drag / UI)
 *   'none'    - no confident gesture
 */
class GestureRecognizer {
  constructor(settings) {
    this.settings = settings;
    this.openPalmSince = {}; // per hand index -> timestamp
    this.OPEN_PALM_HOLD_MS = 2000;
  }

  /** Returns true if landmark `tip` is farther from the wrist than `pip`, i.e. finger is extended. */
  static _isExtended(landmarks, tipIdx, pipIdx, mcpIdx) {
    const wrist = landmarks[HandTracker.LM.WRIST];
    const tip = landmarks[tipIdx], pip = landmarks[pipIdx], mcp = landmarks[mcpIdx];
    const tipDist = Utilities.dist(tip, wrist);
    const pipDist = Utilities.dist(pip, wrist);
    const mcpDist = Utilities.dist(mcp, wrist);
    return tipDist > pipDist && pipDist >= mcpDist * 0.92;
  }

  static _thumbExtended(landmarks, handedness) {
    // Thumb extension is measured sideways rather than by distance-from-wrist,
    // since the thumb's joint geometry differs from the other four fingers.
    const tip = landmarks[HandTracker.LM.THUMB_TIP];
    const mcp = landmarks[HandTracker.LM.THUMB_TIP - 3];
    const dx = tip.x - mcp.x;
    return handedness === 'Right' ? dx < -0.02 : dx > 0.02;
  }

  classify(hand) {
    const { landmarks, handedness, index } = hand;
    const LM = HandTracker.LM;
    const sensitivity = this.settings.get('gestureSensitivity'); // 0..1, currently informs pinch threshold

    const indexExt = GestureRecognizer._isExtended(landmarks, LM.INDEX_TIP, LM.INDEX_PIP, LM.INDEX_MCP);
    const middleExt = GestureRecognizer._isExtended(landmarks, LM.MIDDLE_TIP, LM.MIDDLE_PIP, LM.MIDDLE_MCP);
    const ringExt = GestureRecognizer._isExtended(landmarks, LM.RING_TIP, LM.RING_PIP, LM.RING_MCP);
    const pinkyExt = GestureRecognizer._isExtended(landmarks, LM.PINKY_TIP, LM.PINKY_PIP, LM.PINKY_MCP);
    const thumbExt = GestureRecognizer._thumbExtended(landmarks, handedness);

    const pinchDist = Utilities.dist(landmarks[LM.THUMB_TIP], landmarks[LM.INDEX_TIP]);
    const pinchThreshold = Utilities.lerp(0.025, 0.075, sensitivity);
    const isPinching = pinchDist < pinchThreshold;

    const extendedCount = [thumbExt, indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;

    let gesture = 'none';
    const drawMode = this.settings.get('drawGesture');

    if (extendedCount >= 5) {
      gesture = 'openPalm';
    } else if (!indexExt && !middleExt && !ringExt && !pinkyExt) {
      gesture = 'erase'; // closed fist
    } else if (indexExt && middleExt && !ringExt && !pinkyExt) {
      gesture = 'select';
    } else if (drawMode === 'thumbIndex' && isPinching) {
      gesture = 'draw';
    } else if (drawMode === 'index' && indexExt && !middleExt && !ringExt && !pinkyExt) {
      gesture = 'draw';
    } else if (isPinching) {
      gesture = 'pinch';
    }

    // Open-palm hold timer, used by the app to trigger the "clear board?" dialog.
    let openPalmHeldMs = 0;
    if (gesture === 'openPalm') {
      if (!this.openPalmSince[index]) this.openPalmSince[index] = performance.now();
      openPalmHeldMs = performance.now() - this.openPalmSince[index];
    } else {
      delete this.openPalmSince[index];
    }

    const fingertip = landmarks[LM.INDEX_TIP];
    return {
      gesture,
      openPalmHeldMs,
      openPalmReady: openPalmHeldMs >= this.OPEN_PALM_HOLD_MS,
      fingertip,
      pinchPoint: {
        x: (landmarks[LM.THUMB_TIP].x + landmarks[LM.INDEX_TIP].x) / 2,
        y: (landmarks[LM.THUMB_TIP].y + landmarks[LM.INDEX_TIP].y) / 2
      },
      handedness
    };
  }
}
