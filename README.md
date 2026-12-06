# Virtual AI Blackboard — Touchless Air-Drawing Canvas

A computer vision whiteboard enabling educators and students to sketch diagrams, write formulas, switch brushes/colors, and manage layers in mid-air using hand gestures or mouse input.

## Live Demo
- **Netlify**: https://blackboardz.netlify.app/
- **GitHub Pages**: https://parshvashah2008.github.io/virtual-blackboard/

## Architecture
- **Web App (`index.html`, `css/`, `js/`)**: Modular Vanilla ES architecture featuring `HandTracker`, `GestureRecognizer`, `CanvasEngine`, `DrawingEngine`, `ShapeEngine`, `LayerManager`, `HistoryManager`, and `UIManager`.
- **Desktop OpenCV Prototype (`python/air_blackboard.py`)**: Standalone Python OpenCV + MediaPipe desktop air-drawing prototype.

## Quick Start (Web)
Open `index.html` over HTTPS or a local static server (`npx serve .`).

## Quick Start (Python Desktop Prototype)
```bash
pip install -r python/requirements.txt
python python/air_blackboard.py
```
