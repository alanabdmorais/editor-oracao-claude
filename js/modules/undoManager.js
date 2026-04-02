// js/modules/undoManager.js

/**
 * UndoManager — global undo stack with Ctrl+Z / Cmd+Z support.
 * Limit: 20 actions.
 */
export class UndoManager {
  constructor() {
    this.stack = [];
    this.maxSize = 20;
    this._bindKeyboard();
  }

  /**
   * Push an action to the undo stack.
   * @param {{ type: string, undo: Function, description?: string }} action
   */
  push(action) {
    this.stack.push(action);
    if (this.stack.length > this.maxSize) {
      this.stack.shift();
    }
    this._updateButton();
  }

  /** Undo the last action */
  undo() {
    if (this.stack.length === 0) return;
    const action = this.stack.pop();
    try {
      action.undo();
    } catch (e) {
      console.error('Undo failed:', e);
    }
    this._updateButton();
  }

  canUndo() {
    return this.stack.length > 0;
  }

  clear() {
    this.stack = [];
    this._updateButton();
  }

  _updateButton() {
    const btn = document.getElementById('undoBtn');
    if (!btn) return;
    btn.disabled = this.stack.length === 0;
    btn.title = this.stack.length > 0
      ? `Desfazer: ${this.stack[this.stack.length - 1].description || 'última ação'}`
      : 'Nada para desfazer';
  }

  _bindKeyboard() {
    document.addEventListener('keydown', (e) => {
      const isMac = navigator.platform.toUpperCase().includes('MAC');
      const ctrlOrCmd = isMac ? e.metaKey : e.ctrlKey;
      if (ctrlOrCmd && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        this.undo();
      }
    });
  }
}
