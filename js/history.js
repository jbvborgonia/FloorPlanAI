// ============================================================
// HISTORY.JS — Undo/Redo command stack
// ============================================================

export class HistoryManager {
  constructor(maxSteps = 50) {
    this.stack = [];
    this.index = -1;
    this.maxSteps = maxSteps;
  }

  push(snapshot) {
    // Remove any redo states
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push(snapshot);
    if (this.stack.length > this.maxSteps) this.stack.shift();
    this.index = this.stack.length - 1;
  }

  undo() {
    if (!this.canUndo()) return null;
    this.index--;
    return this.stack[this.index];
  }

  redo() {
    if (!this.canRedo()) return null;
    this.index++;
    return this.stack[this.index];
  }

  canUndo() { return this.index > 0; }
  canRedo() { return this.index < this.stack.length - 1; }

  snapshot(doc) {
    return JSON.parse(JSON.stringify(doc.toJSON()));
  }
}
