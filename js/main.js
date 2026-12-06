/**
 * main.js — App
 * Composition root: instantiates every module and owns the per-frame loop
 * that turns "camera frame -> hand landmarks -> gesture -> drawing action".
 * Also provides a mouse/touch fallback path so the board is usable (and
 * testable) without a webcam or with gestures switched off.
 */
class App {
  constructor() {
    this.settings = new SettingsManager();
    this.video = document.getElementById('webcam');
    this.inkCanvas = document.getElementById('inkCanvas');
    this.overlayCanvas = document.getElementById('overlayCanvas');

    this.layerManager = new LayerManager(() => this.canvasEngine && this.canvasEngine.recompositeInk());
    this.canvasEngine = new CanvasEngine(this.video, this.inkCanvas, this.overlayCanvas, this.layerManager);
    this.history = new HistoryManager();
    this.storage = new StorageManager(this.canvasEngine, this.layerManager, this.settings);
    this.ui = new UIManager(this.settings, this.history, this.storage, this.layerManager);
    this.drawing = new DrawingEngine(this.layerManager, this.history);
    this.shapes = new ShapeEngine(this.layerManager, this.history);

    this.camera = new CameraManager(this.video, this.settings, {
      onLost: () => document.getElementById('cameraLostBanner').classList.remove('hidden'),
      onRestored: () => document.getElementById('cameraLostBanner').classList.add('hidden')
    });
    this.tracker = new HandTracker(this.video, this.settings);
    this.gestureRecognizer = new GestureRecognizer(this.settings);

    this._perHandState = {}; // index -> {drawing:bool, erasing:bool, shapeStarted:bool}
    this._fpsFrames = 0; this._fpsLast = performance.now();

    this._wireUiCallbacks();
    this._wireMouseFallback();
    this.tracker.onResults = (hands) => this._onHandResults(hands);

    document.body.classList.toggle('high-contrast', this.settings.get('highContrast'));
    document.body.classList.toggle('large-icons', this.settings.get('largeIcons'));
    if (this.settings.get('theme') === 'light') { document.body.classList.add('theme-light'); document.body.classList.remove('theme-dark'); }
  }

  async start() {
    try {
      const { width, height } = await this.camera.start();
      this.canvasEngine.resize(width, height);
      this._hideCameraError();
      this._restoreAutosave();
      if (!this._looping) { this._looping = true; this._loop(); }
      if (!this._autosaveTimer) this._autosaveTimer = setInterval(() => this.storage.autosave(), 15000);
    } catch (err) {
      console.error('Camera start failed:', err);
      this._showCameraError(err);
      if (!this._looping) {
        this.canvasEngine.resize(1280, 720);
        this._looping = true;
        this._loop();
      }
    }
  }

  /**
   * getUserMedia failures are common and have very different fixes —
   * surface the actual DOMException name/message instead of one generic
   * alert, and offer a one-click retry (useful right after the user grants
   * the permission prompt, or reconnects a webcam).
   */
  _showCameraError(err) {
    const title = document.getElementById('cameraErrorTitle');
    const detail = document.getElementById('cameraErrorDetail');
    const panel = document.getElementById('cameraErrorPanel');
    const name = err && err.name;
    const explanations = {
      NotAllowedError: 'Camera permission was denied. Click the camera/lock icon in the address bar, allow camera access for this site, then try again.',
      PermissionDeniedError: 'Camera permission was denied. Click the camera/lock icon in the address bar, allow camera access for this site, then try again.',
      NotFoundError: 'No camera was found on this device. Connect a webcam, or continue with the mouse.',
      NotReadableError: 'The camera is already in use by another app or browser tab. Close it there, then try again.',
      OverconstrainedError: 'No camera on this device supports the requested resolution — try a lower Camera resolution in Settings.',
      SecurityError: 'Camera access is blocked because this page isn\u2019t loaded over HTTPS (or localhost). Serve it over HTTPS and reload.',
      TypeError: 'This browser doesn\u2019t expose a camera API in this context (e.g. an insecure origin, or camera APIs disabled). Try HTTPS or a different browser.'
    };
    title.textContent = name ? `Camera unavailable (${name})` : 'Camera unavailable';
    detail.textContent = explanations[name] || (err && err.message) || 'Check your browser/OS camera permissions and try again.';
    panel.classList.remove('hidden');
  }

  _hideCameraError() { document.getElementById('cameraErrorPanel').classList.add('hidden'); }


  _restoreAutosave() {
    const saved = this.storage.loadAutosave();
    if (saved && saved.layers && saved.layers.length) {
      // Only auto-restore if there is actually ink, so first-run users see a clean board.
      const hasContent = saved.layers.some(l => l.scene && l.scene.length);
      if (hasContent) this.layerManager.loadFromSerialized(saved.layers);
    }
  }

  _wireUiCallbacks() {
    document.getElementById('cameraRetryBtn').addEventListener('click', () => this.start());
    document.getElementById('cameraDismissBtn').addEventListener('click', () => this._hideCameraError());
    this.ui.onClearConfirmed = () => {
      const layer = this.layerManager.activeLayer;
      const prevScene = this.layerManager.layers.map(l => ({ layer: l, scene: [...l.scene] }));
      this.history.push({
        do: () => { this.layerManager.layers.forEach(l => { l.scene = []; this.layerManager.renderLayerFromScene(l); }); },
        undo: () => { prevScene.forEach(({ layer, scene }) => { layer.scene = scene; this.layerManager.renderLayerFromScene(layer); }); }
      });
    };
    this.ui.onCameraSettingChange = (key, value) => {
      this.settings.set(key, value);
      this.camera.restart()
        .then(({ width, height }) => { this.canvasEngine.resize(width, height); this._hideCameraError(); })
        .catch(err => this._showCameraError(err));
    };
    this.ui.onTrackerConfigChange = () => this.tracker.refreshOptions();
    this.ui.onExportSvg = () => {
      const scene = this.layerManager.layers.filter(l => l.visible).flatMap(l => l.scene);
      this.storage.exportSVG(scene, this.canvasEngine.width, this.canvasEngine.height);
    };
    this.ui.onPolygonEnterKey = () => this.shapes.commitPolygon();
  }

  // ---------------- mouse/touch fallback (accessibility + testing without a webcam) ----------------
  _wireMouseFallback() {
    let down = false;
    const posFromEvent = (e) => {
      const rect = this.overlayCanvas.getBoundingClientRect();
      const scaleX = this.canvasEngine.width / rect.width, scaleY = this.canvasEngine.height / rect.height;
      return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
    };
    this.overlayCanvas.style.pointerEvents = 'auto';
    this.overlayCanvas.addEventListener('mousedown', (e) => {
      down = true;
      const p = posFromEvent(e);
      this._toolDown(p);
    });
    window.addEventListener('mousemove', (e) => {
      if (!down) return;
      this._toolMove(posFromEvent(e));
    });
    window.addEventListener('mouseup', (e) => { if (!down) return; down = false; this._toolUp(posFromEvent(e)); });
    this.overlayCanvas.addEventListener('click', (e) => {
      if (this.ui.state.tool === 'text' && this.ui.awaitingTextPlacement) {
        this.drawing.placeText(posFromEvent(e), this.ui.getTextStyle());
        this.ui.awaitingTextPlacement = false;
      }
    });
  }

  _toolDown(p) {
    const tool = this.ui.state.tool;
    if (tool === 'pen' || tool === 'brush' || tool === 'highlighter') this.drawing.beginStroke(p, this.ui.getBrushStyle());
    else if (tool === 'eraser') { this.drawing.beginErase(); this.drawing.eraseAt(p, this.ui.state.eraserRadius); }
    else if (tool === 'shapes') this.shapes.begin(this.ui.state.shape, p, this.ui.getShapeStyle());
  }
  _toolMove(p) {
    const tool = this.ui.state.tool;
    if (tool === 'pen' || tool === 'brush' || tool === 'highlighter') this.drawing.extendStroke(p);
    else if (tool === 'eraser') this.drawing.eraseAt(p, this.ui.state.eraserRadius);
    else if (tool === 'shapes') this.shapes.update(p);
  }
  _toolUp() {
    const tool = this.ui.state.tool;
    if (tool === 'pen' || tool === 'brush' || tool === 'highlighter') this.drawing.endStroke();
    else if (tool === 'eraser') this.drawing.endErase();
    else if (tool === 'shapes' && this.ui.state.shape !== 'polygon') this.shapes.commit();
  }

  // ---------------- main loop ----------------
  _loop() {
    const tick = async () => {
      try {
        if (this.video.readyState >= 2) {
          this.camera.markFrameReceived();
          await this.tracker.sendFrame();
        }
        this._tickFps();
      } catch (err) {
        // Never let a single bad frame (e.g. a transient MediaPipe hiccup)
        // kill the whole loop — log it and keep ticking.
        console.error('Frame loop error:', err);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _tickFps() {
    this._fpsFrames++;
    const now = performance.now();
    if (now - this._fpsLast >= 1000) {
      this.ui.updateFps(this._fpsFrames);
      this._fpsFrames = 0; this._fpsLast = now;
    }
  }

  // ---------------- gesture -> action ----------------
  _onHandResults(hands) {
    this.ui.updateHandStatus(hands.length);
    this.canvasEngine.clearOverlay();
    const octx = this.canvasEngine.overlayCtx;

    if (hands.length === 0) {
      if (!this._noHandSince) this._noHandSince = performance.now();
      if (performance.now() - this._noHandSince > 2500) {
        // #gestureHint is position:fixed, so it needs actual viewport
        // coordinates here, not the canvas's internal pixel resolution.
        this.ui.showGestureHint('Hold one hand up, palm toward the camera', window.innerWidth / 2, window.innerHeight / 2);
        this.ui.dom.gestureHint.style.transform = 'translate(-50%, -50%)';
      }
    } else {
      this._noHandSince = null;
      this.ui.hideGestureHint();
    }

    if (this.settings.get('showLandmarks')) this._drawSkeletons(octx, hands);

    let anyOpenPalmReady = false;
    let anyOpenPalm = false;
    let primaryGestureLabel = null;

    hands.forEach((hand) => {
      const g = this.gestureRecognizer.classify(hand);
      const px = this.canvasEngine.toPixel(g.fingertip);
      const state = this._perHandState[hand.index] || (this._perHandState[hand.index] = {});

      this._drawCursor(octx, px, g.gesture);
      if (!primaryGestureLabel) primaryGestureLabel = g.gesture;
      if (g.gesture === 'openPalm') anyOpenPalm = true;

      switch (g.gesture) {
        case 'draw':
          this._handleDrawGesture(state, px);
          break;
        case 'erase':
          this._handleEraseGesture(state, px);
          break;
        case 'select':
          this._endAnyActiveAction(state);
          break;
        case 'openPalm':
          this._endAnyActiveAction(state);
          if (g.openPalmReady) anyOpenPalmReady = true;
          this._drawOpenPalmProgress(octx, px, g.openPalmHeldMs, this.gestureRecognizer.OPEN_PALM_HOLD_MS);
          break;
        default:
          this._endAnyActiveAction(state);
      }
    });

    if (hands.length === 0) Object.values(this._perHandState).forEach(state => this._endAnyActiveAction(state));
    if (anyOpenPalmReady && !this._clearDialogShown) { this._clearDialogShown = true; this.ui.requestClearBoard(); }
    if (!anyOpenPalm) this._clearDialogShown = false;

    this.canvasEngine.recompositeInk();
    this.shapes.renderPreview(octx);
    this.ui._updateModePill(primaryGestureLabel || undefined);
  }

  _handleDrawGesture(state, px) {
    const tool = this.ui.state.tool;
    if (tool === 'shapes') {
      if (!state.shapeStarted) { this.shapes.begin(this.ui.state.shape, px, this.ui.getShapeStyle()); state.shapeStarted = true; }
      else this.shapes.update(px);
      return;
    }
    if (tool === 'text') {
      if (this.ui.awaitingTextPlacement) { this.drawing.placeText(px, this.ui.getTextStyle()); this.ui.awaitingTextPlacement = false; }
      return;
    }
    if (tool === 'pen' || tool === 'brush' || tool === 'highlighter') {
      if (!state.drawingStroke) { this.drawing.beginStroke(px, this.ui.getBrushStyle()); state.drawingStroke = true; }
      else this.drawing.extendStroke(px);
    }
  }

  _handleEraseGesture(state, px) {
    if (!state.erasing) { this.drawing.beginErase(); state.erasing = true; }
    this.drawing.eraseAt(px, this.ui.state.eraserRadius);
  }

  _endAnyActiveAction(state) {
    if (!state) return;
    if (state.drawingStroke) { this.drawing.endStroke(); state.drawingStroke = false; }
    if (state.erasing) { this.drawing.endErase(); state.erasing = false; }
    if (state.shapeStarted) { this.shapes.commit(); state.shapeStarted = false; }
  }

  // ---------------- overlay drawing helpers ----------------
  _drawCursor(ctx, px, gesture) {
    ctx.save();
    const colors = { draw: '#8fbf8a', erase: '#d9705b', select: '#7fa8c9', openPalm: '#e8d174', pinch: '#a68bc2', none: 'rgba(244,242,234,0.4)' };
    ctx.strokeStyle = colors[gesture] || colors.none;
    ctx.fillStyle = colors[gesture] || colors.none;
    ctx.lineWidth = 2;
    const r = gesture === 'erase' ? this.ui.state.eraserRadius : 9;
    ctx.beginPath(); ctx.arc(px.x, px.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(px.x, px.y, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  _drawOpenPalmProgress(ctx, px, heldMs, totalMs) {
    const pct = Utilities.clamp(heldMs / totalMs, 0, 1);
    ctx.save();
    ctx.strokeStyle = '#e8d174'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(px.x, px.y, 26, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  _drawSkeletons(ctx, hands) {
    const connections = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[0,9],[9,10],[10,11],[11,12],[0,13],[13,14],[14,15],[15,16],[0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17]];
    hands.forEach(hand => {
      ctx.save();
      ctx.strokeStyle = 'rgba(127,168,201,0.6)'; ctx.lineWidth = 1.5;
      connections.forEach(([a, b]) => {
        const pa = this.canvasEngine.toPixel(hand.landmarks[a]), pb = this.canvasEngine.toPixel(hand.landmarks[b]);
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      });
      ctx.fillStyle = 'rgba(244,242,234,0.8)';
      hand.landmarks.forEach(lm => { const p = this.canvasEngine.toPixel(lm); ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI * 2); ctx.fill(); });
      ctx.restore();
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new App();
  window.__app = app; // handy for console debugging
  app.start();
});
