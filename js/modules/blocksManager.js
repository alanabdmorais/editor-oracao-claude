// js/modules/blocksManager.js
import { splitIntoBlocks, showToast, uid } from '../utils/helpers.js';

/**
 * BlocksManager — manages the array of text blocks.
 * Each block: { id, text }
 * Now supports UndoManager integration and auto-save on blur.
 */
export class BlocksManager {
  constructor() {
    this.blocks = [];
    this.container = document.getElementById('blocksContainer');
    this._undoManager = null;
  }

  /** Attach an UndoManager instance */
  setUndoManager(undoManager) {
    this._undoManager = undoManager;
  }

  /** Push to undo stack if manager available */
  _pushUndo(action) {
    if (this._undoManager) this._undoManager.push(action);
  }

  /** Load blocks from a raw text string */
  loadFromText(text) {
    const sentences = splitIntoBlocks(text);
    this.blocks = sentences.map(t => ({ id: uid(), text: t }));
    this.render();
  }

  /** Add an empty block at the end */
  addBlock(text = '') {
    const newBlock = { id: uid(), text };
    this.blocks.push(newBlock);
    this._pushUndo({
      type: 'addBlock',
      description: 'Adicionar bloco',
      undo: () => {
        this.blocks = this.blocks.filter(b => b.id !== newBlock.id);
        this.render();
      }
    });
    this.render();
  }

  /** Remove a block by id */
  removeBlock(id) {
    if (this.blocks.length <= 1) {
      showToast('Mantenha pelo menos um bloco.', 'error');
      return;
    }
    const idx = this.blocks.findIndex(b => b.id === id);
    const removed = { ...this.blocks[idx] };
    this.blocks = this.blocks.filter(b => b.id !== id);
    this._pushUndo({
      type: 'removeBlock',
      description: 'Remover bloco',
      undo: () => {
        this.blocks.splice(idx, 0, removed);
        this.render();
      }
    });
    this.render();
  }

  /** Merge block with the next one */
  mergeWithNext(id) {
    const idx = this.blocks.findIndex(b => b.id === id);
    if (idx < 0 || idx >= this.blocks.length - 1) return;
    const prevA = { ...this.blocks[idx] };
    const prevB = { ...this.blocks[idx + 1] };
    const merged = this.blocks[idx].text.trim() + ' ' + this.blocks[idx + 1].text.trim();
    this.blocks.splice(idx, 2, { id: uid(), text: merged });
    this._pushUndo({
      type: 'mergeBlocks',
      description: 'Unir blocos',
      undo: () => {
        this.blocks.splice(idx, 1, prevA, prevB);
        this.render();
      }
    });
    this.render();
  }

  /** Split block at cursor position */
  splitBlock(id, cursorPos) {
    const idx = this.blocks.findIndex(b => b.id === id);
    if (idx < 0) return;
    const text = this.blocks[idx].text;
    if (cursorPos <= 0 || cursorPos >= text.length) {
      showToast('Coloque o cursor no meio do texto para dividir.', 'error');
      return;
    }
    const a = text.slice(0, cursorPos).trim();
    const b = text.slice(cursorPos).trim();
    if (!a || !b) {
      showToast('Não é possível criar um bloco vazio.', 'error');
      return;
    }
    const original = { ...this.blocks[idx] };
    const blockA = { id: uid(), text: a };
    const blockB = { id: uid(), text: b };
    this.blocks.splice(idx, 1, blockA, blockB);
    this._pushUndo({
      type: 'splitBlock',
      description: 'Dividir bloco',
      undo: () => {
        this.blocks.splice(idx, 2, original);
        this.render();
      }
    });
    this.render();
  }

  /** Sync blocks from DOM textareas */
  syncFromDOM() {
    this.blocks = this.blocks.map(b => {
      const el = document.querySelector(`textarea[data-id="${b.id}"]`);
      return { ...b, text: el ? el.value.trim() : b.text };
    });
  }

  /** Render blocks list to DOM */
  render() {
    this.syncFromDOM();
    this.container.innerHTML = '';
    this.blocks.forEach((block, i) => {
      const item = document.createElement('div');
      item.className = 'block-item';
      item.dataset.id = block.id;
      item.draggable = true;

      item.innerHTML = `
        <span class="block-handle" title="Arrastar">⠿</span>
        <span class="block-number">${i + 1}</span>
        <textarea class="block-textarea" data-id="${block.id}" rows="2">${block.text}</textarea>
        <div class="block-actions">
          <button class="btn btn-icon" data-action="split" data-id="${block.id}" title="Dividir no cursor">✂</button>
          ${i < this.blocks.length - 1
            ? `<button class="btn btn-icon" data-action="merge" data-id="${block.id}" title="Unir com próximo">⊕</button>`
            : ''}
          <button class="btn btn-danger" data-action="remove" data-id="${block.id}" title="Remover">✕</button>
        </div>
      `;
      this.container.appendChild(item);
    });

    this._bindEvents();
    this._bindAutoSave();
    this._initDnD();
  }

  _bindEvents() {
    // Use a fresh listener each render by cloning container
    const handler = (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const { action, id } = btn.dataset;

      // sync first
      this.blocks = this.blocks.map(b => {
        const el = document.querySelector(`textarea[data-id="${b.id}"]`);
        return { ...b, text: el ? el.value : b.text };
      });

      if (action === 'remove') this.removeBlock(id);
      if (action === 'merge') this.mergeWithNext(id);
      if (action === 'split') {
        const ta = document.querySelector(`textarea[data-id="${id}"]`);
        if (ta) this.splitBlock(id, ta.selectionStart);
      }
    };

    // Remove old listener and add fresh one
    this.container.removeEventListener('click', this._clickHandler);
    this._clickHandler = handler;
    this.container.addEventListener('click', handler);
  }

  /** Auto-save text on blur (leaving a textarea) */
  _bindAutoSave() {
    this.container.querySelectorAll('textarea[data-id]').forEach(ta => {
      ta.addEventListener('blur', () => {
        const id = ta.dataset.id;
        const block = this.blocks.find(b => b.id === id);
        if (!block) return;
        const oldText = block.text;
        const newText = ta.value.trim();
        if (oldText === newText) return;

        // Update in memory
        block.text = newText;

        // Push undo
        this._pushUndo({
          type: 'editBlockText',
          description: `Editar texto do bloco ${id}`,
          undo: () => {
            block.text = oldText;
            const el = document.querySelector(`textarea[data-id="${id}"]`);
            if (el) el.value = oldText;
          }
        });
      });
    });
  }

  _initDnD() {
    let dragging = null;
    this.container.querySelectorAll('.block-item').forEach(item => {
      item.addEventListener('dragstart', () => {
        dragging = item;
        setTimeout(() => item.style.opacity = '0.4', 0);
      });
      item.addEventListener('dragend', () => {
        item.style.opacity = '';
        const oldBlocks = [...this.blocks];
        dragging = null;
        const newOrder = [];
        this.container.querySelectorAll('.block-item').forEach(el => {
          const found = this.blocks.find(b => b.id === el.dataset.id);
          const ta = el.querySelector('textarea');
          if (found) newOrder.push({ ...found, text: ta ? ta.value : found.text });
        });
        this.blocks = newOrder;
        this._pushUndo({
          type: 'reorderBlocks',
          description: 'Reordenar blocos',
          undo: () => {
            this.blocks = oldBlocks;
            this.render();
          }
        });
        this.render();
      });
      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (dragging && dragging !== item) {
          item.classList.add('drag-over');
          const rect = item.getBoundingClientRect();
          const mid = rect.top + rect.height / 2;
          if (e.clientY < mid) {
            this.container.insertBefore(dragging, item);
          } else {
            this.container.insertBefore(dragging, item.nextSibling);
          }
        }
      });
      item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
      item.addEventListener('drop', () => item.classList.remove('drag-over'));
    });
  }

  /** Returns clean array of blocks */
  getBlocks() {
    this.blocks = this.blocks.map(b => {
      const el = document.querySelector(`textarea[data-id="${b.id}"]`);
      return { ...b, text: el ? el.value.trim() : b.text };
    });
    return this.blocks.filter(b => b.text.length > 0);
  }
}
