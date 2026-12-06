/**
 * UIManager
 * Owns every DOM panel (toolbar, brush settings, color picker, text tool,
 * settings, virtual keyboard, layers) and exposes the current tool/style
 * as plain getters so DrawingEngine/ShapeEngine don't need to know
 * anything about the DOM. This is the only module that touches
 * `document.querySelector` directly.
 */
class UIManager {
  constructor(settings, history, storage, layerManager) {
    this.settings = settings;
    this.history = history;
    this.storage = storage;
    this.layerManager = layerManager;

    this.state = {
      tool: 'pen',
      shape: 'rectangle',
      color: '#f4f2ea',
      recentColors: JSON.parse(localStorage.getItem('vab-recent-colors') || '[]'),
      brush: { width: 6, opacity: 1, smoothness: 0.5, type: 'normal' },
      text: { text: '', font: "'Caveat', cursive", size: 32, bold: false, italic: false, underline: false, rotation: 0 },
      eraserRadius: 24
    };

    this._cacheDom();
    this._buildColorSwatches();
    this._buildKeyboard();
    this._bindToolbar();
    this._bindBrushPanel();
    this._bindColorPanel();
    this._bindTextPanel();
    this._bindSettingsPanel();
    this._bindLayersPanel();
    this._bindTopBar();
    this._bindDraggableToolbar();
    this._bindShortcuts();
    this._bindHistoryButtons();
    this.renderLayerList();
  }

  // ---------------- style getters used by drawing/shape engines ----------------
  getBrushStyle() {
    return { color: this.state.color, width: this.state.brush.width, opacity: this.state.brush.opacity, smoothness: this.state.brush.smoothness, brushType: this.state.tool === 'highlighter' ? 'highlighter' : this.state.brush.type };
  }
  getShapeStyle() { return { color: this.state.color, width: this.state.brush.width, opacity: this.state.brush.opacity, fill: false }; }
  getTextStyle() { return { ...this.state.text, color: this.state.color }; }

  setTool(tool) {
    this.state.tool = tool;
    this.dom.toolBtns.forEach(b => b.classList.toggle('active', b.dataset.tool === tool));
    this.dom.shapeMenu.classList.toggle('hidden', tool !== 'shapes');
    this.dom.brushPanel.classList.toggle('hidden', !(tool === 'pen' || tool === 'brush' || tool === 'highlighter'));
    this.dom.textPanel.classList.toggle('hidden', tool !== 'text');
    this.dom.colorPanel.classList.add('hidden');
    this._updateModePill();
  }

  setColor(hex) {
    this.state.color = hex;
    this.dom.hexInput.value = hex;
    if (!this.state.recentColors.includes(hex)) {
      this.state.recentColors.unshift(hex);
      this.state.recentColors = this.state.recentColors.slice(0, 10);
      localStorage.setItem('vab-recent-colors', JSON.stringify(this.state.recentColors));
      this._renderRecentColors();
    }
    document.querySelectorAll('.swatch').forEach(s => s.classList.toggle('active', s.dataset.color === hex));
  }

  _updateModePill(gesture) {
    const pill = this.dom.modeStatus;
    pill.className = 'pill';
    const label = gesture || this.state.tool;
    const map = { draw: 'mode-draw', pen: 'mode-draw', brush: 'mode-draw', erase: 'mode-erase', eraser: 'mode-erase', select: 'mode-select' };
    if (map[label]) pill.classList.add(map[label]);
    pill.textContent = label;
  }

  // ---------------- DOM caching ----------------
  _cacheDom() {
    const q = sel => document.querySelector(sel);
    this.dom = {
      toolBtns: document.querySelectorAll('.tool-btn[data-tool]'),
      shapeMenu: q('#shapeMenu'),
      brushPanel: q('#brushPanel'),
      colorPanel: q('#colorPanel'),
      textPanel: q('#textPanel'),
      settingsPanel: q('#settingsPanel'),
      layersPanel: q('#layersPanel'),
      colorSwatches: q('#colorSwatches'),
      recentColors: q('#recentColors'),
      hexInput: q('#hexInput'),
      rgbWheel: q('#rgbWheel'),
      toolbar: q('#toolbar'),
      toolbarHandle: q('#toolbarHandle'),
      undoBtn: q('#undoBtn'), redoBtn: q('#redoBtn'), clearBtn: q('#clearBtn'),
      saveBtn: q('#saveBtn'), loadBtn: q('#loadBtn'), loadFileInput: q('#loadFileInput'),
      screenshotBtn: q('#screenshotBtn'), keyboardBtn: q('#keyboardBtn'),
      colorPickerBtn: q('#colorPickerBtn'),
      virtualKeyboard: q('#virtualKeyboard'),
      textInput: q('#textInput'), placeTextBtn: q('#placeTextBtn'),
      fontFamily: q('#fontFamily'), fontSize: q('#fontSize'),
      boldToggle: q('#boldToggle'), italicToggle: q('#italicToggle'), underlineToggle: q('#underlineToggle'),
      textRotation: q('#textRotation'),
      clearConfirm: q('#clearConfirm'), confirmClearYes: q('#confirmClearYes'), confirmClearNo: q('#confirmClearNo'),
      fpsCounter: q('#fpsCounter'), handStatus: q('#handStatus'), modeStatus: q('#modeStatus'),
      themeToggle: q('#themeToggle'), settingsBtn: q('#settingsBtn'),
      layerList: q('#layerList'), addLayerBtn: q('#addLayerBtn'),
      gestureHint: q('#gestureHint')
    };
  }

  _buildColorSwatches() {
    const palette = ['#14171a', '#f4f2ea', '#7fa8c9', '#d9705b', '#8fbf8a', '#e8d174', '#dd9a55', '#a68bc2', '#d992b0', '#7ecbc9'];
    this.dom.colorSwatches.innerHTML = palette.map(c => `<div class="swatch" data-color="${c}" style="background:${c}"></div>`).join('');
    this.dom.colorSwatches.querySelectorAll('.swatch').forEach(sw => sw.addEventListener('click', () => this.setColor(sw.dataset.color)));
    this.setColor(this.state.color);
  }

  _renderRecentColors() {
    this.dom.recentColors.innerHTML = this.state.recentColors.map(c => `<div class="swatch" data-color="${c}" style="background:${c}"></div>`).join('');
    this.dom.recentColors.querySelectorAll('.swatch').forEach(sw => sw.addEventListener('click', () => this.setColor(sw.dataset.color)));
  }

  // ---------------- toolbar ----------------
  _bindToolbar() {
    this.dom.toolBtns.forEach(btn => btn.addEventListener('click', () => {
      if (btn.dataset.tool === 'shapes') { this.dom.shapeMenu.classList.toggle('hidden'); }
      this.setTool(btn.dataset.tool);
    }));
    document.querySelectorAll('#shapeMenu [data-shape]').forEach(btn => btn.addEventListener('click', () => {
      this.state.shape = btn.dataset.shape;
      document.querySelectorAll('#shapeMenu [data-shape]').forEach(b => b.classList.toggle('active', b === btn));
    }));
    this.dom.colorPickerBtn.addEventListener('click', () => this.dom.colorPanel.classList.toggle('hidden'));
    this.dom.saveBtn.addEventListener('click', () => this._showSaveMenu());
    this.dom.loadBtn.addEventListener('click', () => this.dom.loadFileInput.click());
    this.dom.loadFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0]; if (!file) return;
      this.storage.loadProjectFromFile(file, (data) => {
        this.layerManager.loadFromSerialized(data.layers);
        this.history.clear();
        this.renderLayerList();
      });
      e.target.value = '';
    });
    this.dom.screenshotBtn.addEventListener('click', () => this.storage.screenshot());
    this.dom.keyboardBtn.addEventListener('click', () => this.dom.virtualKeyboard.classList.toggle('hidden'));
    this.dom.clearBtn.addEventListener('click', () => this.requestClearBoard());
    this.dom.confirmClearYes.addEventListener('click', () => { this.onClearConfirmed && this.onClearConfirmed(); this.dom.clearConfirm.classList.add('hidden'); });
    this.dom.confirmClearNo.addEventListener('click', () => this.dom.clearConfirm.classList.add('hidden'));
  }

  _showSaveMenu() {
    const choice = prompt('Save as: png, jpg, pdf, svg, or project (json)?', 'project');
    if (!choice) return;
    const c = choice.trim().toLowerCase();
    if (c === 'png') this.storage.exportPNG();
    else if (c === 'jpg' || c === 'jpeg') this.storage.exportJPG();
    else if (c === 'pdf') this.storage.exportPDF();
    else if (c === 'svg') this.onExportSvg && this.onExportSvg();
    else this.storage.saveProjectToFile();
  }

  requestClearBoard() { this.dom.clearConfirm.classList.remove('hidden'); }
  hideClearConfirm() { this.dom.clearConfirm.classList.add('hidden'); }

  _bindHistoryButtons() {
    this.dom.undoBtn.addEventListener('click', () => this.history.undo());
    this.dom.redoBtn.addEventListener('click', () => this.history.redo());
    this.history.onChange = (canUndo, canRedo) => {
      this.dom.undoBtn.style.opacity = canUndo ? 1 : 0.35;
      this.dom.redoBtn.style.opacity = canRedo ? 1 : 0.35;
    };
  }

  // ---------------- brush panel ----------------
  _bindBrushPanel() {
    const q = sel => document.querySelector(sel);
    q('#brushType').addEventListener('change', e => this.state.brush.type = e.target.value);
    q('#brushWidth').addEventListener('input', e => { this.state.brush.width = +e.target.value; q('#widthVal').textContent = e.target.value; });
    q('#brushOpacity').addEventListener('input', e => { this.state.brush.opacity = e.target.value / 100; q('#opacityVal').textContent = e.target.value; });
    q('#brushSmoothness').addEventListener('input', e => { this.state.brush.smoothness = e.target.value / 100; q('#smoothVal').textContent = e.target.value; });
  }

  // ---------------- color panel (RGB wheel + hex) ----------------
  _bindColorPanel() {
    this._drawColorWheel();
    this.dom.rgbWheel.addEventListener('click', (e) => {
      const rect = this.dom.rgbWheel.getBoundingClientRect();
      const ctx = this.dom.rgbWheel.getContext('2d');
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      const px = ctx.getImageData(x, y, 1, 1).data;
      if (px[3] === 0) return;
      this.setColor(Utilities.rgbToHex(px[0], px[1], px[2]));
    });
    this.dom.hexInput.addEventListener('change', (e) => {
      let v = e.target.value.trim(); if (!v.startsWith('#')) v = '#' + v;
      if (/^#[0-9a-fA-F]{6}$/.test(v)) this.setColor(v);
    });
    this._renderRecentColors();
  }

  _drawColorWheel() {
    const canvas = this.dom.rgbWheel;
    const ctx = canvas.getContext('2d');
    const cx = canvas.width / 2, cy = canvas.height / 2, radius = canvas.width / 2;
    const img = ctx.createImageData(canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const dx = x - cx, dy = y - cy;
        const dist = Math.hypot(dx, dy);
        const idx = (y * canvas.width + x) * 4;
        if (dist <= radius) {
          const angle = (Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI);
          const sat = dist / radius;
          const { r, g, b } = Utilities.hsvToRgb(angle, sat, 1);
          img.data[idx] = r; img.data[idx + 1] = g; img.data[idx + 2] = b; img.data[idx + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // ---------------- text panel ----------------
  _bindTextPanel() {
    this.dom.textInput.addEventListener('input', e => this.state.text.text = e.target.value);
    this.dom.fontFamily.addEventListener('change', e => this.state.text.font = e.target.value);
    this.dom.fontSize.addEventListener('input', e => this.state.text.size = +e.target.value);
    this.dom.boldToggle.addEventListener('click', () => { this.state.text.bold = !this.state.text.bold; this.dom.boldToggle.classList.toggle('on', this.state.text.bold); });
    this.dom.italicToggle.addEventListener('click', () => { this.state.text.italic = !this.state.text.italic; this.dom.italicToggle.classList.toggle('on', this.state.text.italic); });
    this.dom.underlineToggle.addEventListener('click', () => { this.state.text.underline = !this.state.text.underline; this.dom.underlineToggle.classList.toggle('on', this.state.text.underline); });
    this.dom.textRotation.addEventListener('input', e => this.state.text.rotation = +e.target.value);
    this.dom.placeTextBtn.addEventListener('click', () => { this.awaitingTextPlacement = true; });
  }

  // ---------------- virtual keyboard ----------------
  _buildKeyboard() {
    const rows = [
      ['1234567890'.split(''), 'wide-none'],
      ['qwertyuiop'.split('')],
      ['asdfghjkl'.split('')],
      ['zxcvbnm'.split('')]
    ];
    const kb = this.dom.virtualKeyboard;
    kb.innerHTML = '';
    rows.forEach(([keys]) => {
      const row = document.createElement('div'); row.className = 'kb-row';
      keys.forEach(k => {
        const btn = document.createElement('button');
        btn.className = 'kb-key'; btn.textContent = k;
        btn.addEventListener('click', () => this._typeKey(k));
        row.appendChild(btn);
      });
      kb.appendChild(row);
    });
    const bottom = document.createElement('div'); bottom.className = 'kb-row';
    const shift = document.createElement('button'); shift.className = 'kb-key wide'; shift.textContent = 'Shift';
    shift.addEventListener('click', () => { this._shift = !this._shift; shift.classList.toggle('active-key', this._shift); this._applyCase(); });
    const caps = document.createElement('button'); caps.className = 'kb-key wide'; caps.textContent = 'Caps';
    caps.addEventListener('click', () => { this._caps = !this._caps; caps.classList.toggle('active-key', this._caps); this._applyCase(); });
    const space = document.createElement('button'); space.className = 'kb-key wide'; space.textContent = 'Space';
    space.addEventListener('click', () => this._typeKey(' '));
    const back = document.createElement('button'); back.className = 'kb-key wide'; back.textContent = '⌫';
    back.addEventListener('click', () => { this.state.text.text = this.state.text.text.slice(0, -1); this.dom.textInput.value = this.state.text.text; });
    const enter = document.createElement('button'); enter.className = 'kb-key wide'; enter.textContent = 'Enter';
    enter.addEventListener('click', () => this._typeKey('\n'));
    bottom.append(shift, caps, space, back, enter);
    kb.appendChild(bottom);
  }

  _applyCase() {
    const upper = this._caps || this._shift;
    this.dom.virtualKeyboard.querySelectorAll('.kb-key').forEach(k => {
      if (k.textContent.length === 1 && /[a-z]/i.test(k.textContent)) k.textContent = upper ? k.textContent.toUpperCase() : k.textContent.toLowerCase();
    });
  }

  _typeKey(k) {
    const ch = (this._caps || this._shift) && /[a-z]/i.test(k) ? k.toUpperCase() : k;
    this.state.text.text += ch;
    this.dom.textInput.value = this.state.text.text;
    if (this._shift) { this._shift = false; this._applyCase(); }
  }

  // ---------------- settings panel ----------------
  _bindSettingsPanel() {
    this._syncSettingsPanel();
    const q = sel => document.querySelector(sel);
    q('#camResolution').addEventListener('change', e => this.onCameraSettingChange && this.onCameraSettingChange('camResolution', e.target.value));
    q('#targetFps').addEventListener('input', e => { this.settings.set('targetFps', +e.target.value); q('#targetFpsVal').textContent = e.target.value; });
    q('#detConf').addEventListener('input', e => { this.settings.set('detectionConfidence', +e.target.value); q('#detConfVal').textContent = e.target.value; this.onTrackerConfigChange && this.onTrackerConfigChange(); });
    q('#trackConf').addEventListener('input', e => { this.settings.set('trackingConfidence', +e.target.value); q('#trackConfVal').textContent = e.target.value; this.onTrackerConfigChange && this.onTrackerConfigChange(); });
    q('#gestureSens').addEventListener('input', e => { this.settings.set('gestureSensitivity', e.target.value / 100); q('#gestureSensVal').textContent = e.target.value; });
    q('#landmarkSmoothing').addEventListener('input', e => { this.settings.set('landmarkSmoothing', e.target.value / 100); q('#smoothingVal').textContent = e.target.value; });
    q('#leftHandedMode').addEventListener('change', e => { this.settings.set('leftHanded', e.target.checked); this._applyToolbarPosition(); });
    q('#showLandmarks').addEventListener('change', e => this.settings.set('showLandmarks', e.target.checked));
    q('#highContrast').addEventListener('change', e => { this.settings.set('highContrast', e.target.checked); document.body.classList.toggle('high-contrast', e.target.checked); });
    q('#largeIcons').addEventListener('change', e => { this.settings.set('largeIcons', e.target.checked); document.body.classList.toggle('large-icons', e.target.checked); });
    q('#toolbarPos').addEventListener('change', e => { this.settings.set('toolbarPosition', e.target.value); this._applyToolbarPosition(); });
    q('#gestureDraw').addEventListener('change', e => this.settings.set('drawGesture', e.target.value));
    q('#resetSettingsBtn').addEventListener('click', () => {
      this.settings.resetToDefaults();
      this._syncSettingsPanel();
      document.body.classList.remove('high-contrast', 'large-icons');
      this._applyToolbarPosition();
      this.onTrackerConfigChange && this.onTrackerConfigChange();
    });
    this._applyToolbarPosition();
  }

  /** Re-reads every settings input's value/checked state from SettingsManager (used after a reset). */
  _syncSettingsPanel() {
    const q = sel => document.querySelector(sel);
    q('#camResolution').value = this.settings.get('camResolution');
    q('#targetFps').value = this.settings.get('targetFps'); q('#targetFpsVal').textContent = this.settings.get('targetFps');
    q('#detConf').value = this.settings.get('detectionConfidence'); q('#detConfVal').textContent = this.settings.get('detectionConfidence');
    q('#trackConf').value = this.settings.get('trackingConfidence'); q('#trackConfVal').textContent = this.settings.get('trackingConfidence');
    q('#gestureSens').value = this.settings.get('gestureSensitivity') * 100; q('#gestureSensVal').textContent = Math.round(this.settings.get('gestureSensitivity') * 100);
    q('#landmarkSmoothing').value = this.settings.get('landmarkSmoothing') * 100; q('#smoothingVal').textContent = Math.round(this.settings.get('landmarkSmoothing') * 100);
    q('#leftHandedMode').checked = this.settings.get('leftHanded');
    q('#showLandmarks').checked = this.settings.get('showLandmarks');
    q('#highContrast').checked = this.settings.get('highContrast');
    q('#largeIcons').checked = this.settings.get('largeIcons');
    q('#toolbarPos').value = this.settings.get('toolbarPosition');
    q('#gestureDraw').value = this.settings.get('drawGesture');
  }

  _applyToolbarPosition() {
    const pos = this.settings.get('leftHanded') ? (this.settings.get('toolbarPosition') === 'left' ? 'right' : 'left') : this.settings.get('toolbarPosition');
    this.dom.toolbar.classList.toggle('pos-right', pos === 'right');
  }

  // ---------------- layers panel ----------------
  _bindLayersPanel() {
    this.dom.addLayerBtn.addEventListener('click', () => { this.layerManager.addLayer(); this.renderLayerList(); });
    this.layerManager.onChange = () => this.renderLayerList();
  }

  renderLayerList() {
    const html = this.layerManager.layers.slice().reverse().map(l => `
      <div class="layer-row ${l.id === this.layerManager.activeLayerId ? 'active' : ''}" data-id="${l.id}" style="display:flex;align-items:center;gap:6px;padding:6px;border-radius:8px;background:${l.id === this.layerManager.activeLayerId ? 'rgba(232,209,116,0.15)' : 'transparent'};">
        <span style="flex:1;font-size:13px;cursor:pointer;" data-action="select">${l.name}</span>
        <button class="icon-btn" data-action="visible" style="width:26px;height:26px;font-size:12px;">${l.visible ? '👁' : '🚫'}</button>
        <button class="icon-btn" data-action="lock" style="width:26px;height:26px;font-size:12px;">${l.locked ? '🔒' : '🔓'}</button>
        <button class="icon-btn" data-action="dup" style="width:26px;height:26px;font-size:12px;">⧉</button>
        <button class="icon-btn" data-action="del" style="width:26px;height:26px;font-size:12px;">✕</button>
      </div>`).join('');
    this.dom.layerList.innerHTML = html;
    this.dom.layerList.querySelectorAll('.layer-row').forEach(row => {
      const id = row.dataset.id;
      row.querySelector('[data-action="select"]').addEventListener('click', () => this.layerManager.setActive(id));
      row.querySelector('[data-action="visible"]').addEventListener('click', () => this.layerManager.toggleVisible(id));
      row.querySelector('[data-action="lock"]').addEventListener('click', () => this.layerManager.toggleLock(id));
      row.querySelector('[data-action="dup"]').addEventListener('click', () => this.layerManager.duplicateLayer(id));
      row.querySelector('[data-action="del"]').addEventListener('click', () => this.layerManager.removeLayer(id));
    });
  }

  // ---------------- top bar ----------------
  _bindTopBar() {
    this.dom.themeToggle.addEventListener('click', () => {
      const light = document.body.classList.toggle('theme-light');
      document.body.classList.toggle('theme-dark', !light);
      this.settings.set('theme', light ? 'light' : 'dark');
    });
    this.dom.settingsBtn.addEventListener('click', () => this.dom.settingsPanel.classList.toggle('hidden'));
  }

  updateFps(fps) { this.dom.fpsCounter.textContent = `${fps} fps`; }
  updateHandStatus(count) { this.dom.handStatus.textContent = count === 0 ? 'no hands' : `${count} hand${count > 1 ? 's' : ''}`; }

  showGestureHint(text, screenX, screenY) {
    this.dom.gestureHint.textContent = text;
    this.dom.gestureHint.style.left = `${screenX}px`;
    this.dom.gestureHint.style.top = `${screenY}px`;
    this.dom.gestureHint.classList.remove('hidden');
  }
  hideGestureHint() { this.dom.gestureHint.classList.add('hidden'); }

  // ---------------- draggable toolbar ----------------
  _bindDraggableToolbar() {
    let dragging = false, offX = 0, offY = 0;
    this.dom.toolbarHandle.addEventListener('mousedown', (e) => {
      dragging = true;
      const rect = this.dom.toolbar.getBoundingClientRect();
      offX = e.clientX - rect.left; offY = e.clientY - rect.top;
      this.dom.toolbar.style.left = rect.left + 'px'; this.dom.toolbar.style.top = rect.top + 'px';
      this.dom.toolbar.style.right = 'auto';
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      this.dom.toolbar.style.left = `${Utilities.clamp(e.clientX - offX, 0, window.innerWidth - 70)}px`;
      this.dom.toolbar.style.top = `${Utilities.clamp(e.clientY - offY, 0, window.innerHeight - 100)}px`;
    });
    window.addEventListener('mouseup', () => dragging = false);
  }

  // ---------------- keyboard shortcuts ----------------
  _bindShortcuts() {
    window.addEventListener('keydown', (e) => {
      const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'z') { e.preventDefault(); this.history.undo(); }
        else if (e.key.toLowerCase() === 'y') { e.preventDefault(); this.history.redo(); }
        else if (e.key.toLowerCase() === 's') { e.preventDefault(); this._showSaveMenu(); }
        else if (e.key.toLowerCase() === 'o') { e.preventDefault(); this.dom.loadFileInput.click(); }
        else if (e.key.toLowerCase() === 'n') { e.preventDefault(); this.requestClearBoard(); }
        return;
      }
      if (inInput) return;
      const map = { p: 'pen', b: 'brush', h: 'highlighter', e: 'eraser', s: 'shapes', t: 'text' };
      if (map[e.key.toLowerCase()]) this.setTool(map[e.key.toLowerCase()]);
      if (e.key === 'Delete') this.requestClearBoard();
      if (e.key === 'Enter' && this.onPolygonEnterKey) this.onPolygonEnterKey();
    });
  }
}
