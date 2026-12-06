/**
 * HistoryManager
 * Stack-based, unlimited undo/redo over the vector "scene" (strokes, shapes,
 * text) rather than raster snapshots — far cheaper in memory and lets
 * Save/Load persist an editable project instead of a flat image.
 *
 * Every mutating action is pushed as a lightweight command object:
 *   { do: () => scene mutated forward, undo: () => scene mutated backward }
 * This keeps DrawingEngine/ShapeEngine free of history bookkeeping.
 */
class HistoryManager {
  constructor(onChange) {
    this.undoStack = [];
    this.redoStack = [];
    this.onChange = onChange || (() => {});
  }

  /** Push and immediately execute a command. Clears the redo stack. */
  push(command) {
    command.do();
    this.undoStack.push(command);
    this.redoStack.length = 0;
    this.onChange(this.canUndo(), this.canRedo());
  }

  undo() {
    const cmd = this.undoStack.pop();
    if (!cmd) return;
    cmd.undo();
    this.redoStack.push(cmd);
    this.onChange(this.canUndo(), this.canRedo());
  }

  redo() {
    const cmd = this.redoStack.pop();
    if (!cmd) return;
    cmd.do();
    this.undoStack.push(cmd);
    this.onChange(this.canUndo(), this.canRedo());
  }

  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }

  clear() {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.onChange(false, false);
  }
}
