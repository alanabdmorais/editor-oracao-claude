// js/modules/recorder.js
import { showToast, formatTime } from '../utils/helpers.js';

/**
 * Recorder — handles microphone recording per block.
 * Enhanced: audio indicator with duration/date, Edit shortcut, replace confirmation modal.
 */
export class Recorder {
  constructor() {
    this.audioState = {};   // blockId -> { blob, url, duration, savedAt }
    this.activeRecorder = null;
    this.activeBlockId = null;
    this.timerInterval = null;
    this.micStream = null;
    this.container = document.getElementById('recordingBlocks');
    this._onEditCallback = null; // callback to switch to edit tab for a block
  }

  /** Set callback called when user clicks "Editar" on a block */
  setEditCallback(fn) {
    this._onEditCallback = fn;
  }

  /** Render recording UI for all blocks */
  render(blocks) {
    this.container.innerHTML = '';

    if (blocks.length === 0) {
      this.container.innerHTML = '<p style="color:var(--text-dim);text-align:center;padding:24px;">Nenhum bloco encontrado.</p>';
      return;
    }

    blocks.forEach((block, i) => {
      const state = this.audioState[block.id] || { blob: null, url: null };
      const hasAudio = !!(state.blob);
      const div = document.createElement('div');
      div.className = `rec-block${hasAudio ? ' has-audio' : ''}`;
      div.dataset.blockId = block.id;

      const audioInfoHtml = hasAudio
        ? `<div class="rec-audio-info">
             <span class="rec-audio-icon">🎵</span>
             ${state.duration ? `<span class="rec-audio-dur">${this._formatDur(state.duration)}</span>` : ''}
             ${state.savedAt ? `<span class="rec-audio-date">Gravado: ${new Date(state.savedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>` : ''}
           </div>`
        : `<div class="rec-audio-info no-audio"><span>❌ Sem áudio</span></div>`;

      div.innerHTML = `
        <div class="rec-block-header">
          <div class="rec-block-text">${this._escapeHtml(block.text)}</div>
          <span class="rec-block-badge">${i + 1}</span>
        </div>
        ${audioInfoHtml}
        <div class="rec-controls">
          <button class="btn-record" data-action="record" data-id="${block.id}">
            <span class="rec-dot">●</span> Gravar
          </button>
          <label class="upload-label" title="Importar arquivo de áudio">
            ↑ Importar
            <input type="file" accept="audio/*" style="display:none" data-upload-id="${block.id}" />
          </label>
          ${hasAudio
            ? `<button class="btn btn-ghost btn-sm" data-action="edit" data-id="${block.id}" title="Ir para edição deste bloco">✏️ Editar</button>
               <button class="btn btn-danger btn-sm" data-action="clear" data-id="${block.id}">✕ Limpar</button>`
            : ''}
          <span class="rec-status ${hasAudio ? 'ok' : ''}" data-status="${block.id}">
            ${hasAudio ? '✓ Áudio pronto' : 'Sem áudio'}
          </span>
          <span class="rec-timer hidden" id="timer_${block.id}">0:00</span>
        </div>
        <div class="audio-preview" data-preview="${block.id}">
          ${state.url ? `<audio controls src="${state.url}"></audio>` : ''}
        </div>
      `;
      this.container.appendChild(div);
    });

    this._bindEvents(blocks);
  }

  _bindEvents(blocks) {
    this.container.querySelectorAll('[data-action="record"]').forEach(btn => {
      btn.addEventListener('click', () => this._requestRecord(btn.dataset.id, blocks));
    });

    this.container.querySelectorAll('[data-upload-id]').forEach(input => {
      input.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) this._requestImport(input.dataset.uploadId, file, blocks);
      });
    });

    this.container.querySelectorAll('[data-action="clear"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        if (this.audioState[id]) URL.revokeObjectURL(this.audioState[id].url);
        delete this.audioState[id];
        this.render(blocks);
        showToast('Áudio removido.', 'info');
      });
    });

    this.container.querySelectorAll('[data-action="edit"]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (this._onEditCallback) this._onEditCallback(btn.dataset.id);
      });
    });
  }

  /** Request record — shows confirmation if audio exists */
  _requestRecord(blockId, blocks) {
    if (this.audioState[blockId] && this.audioState[blockId].blob) {
      this._confirmReplace(
        'Já existe áudio neste bloco. Deseja substituir?',
        () => this.toggleRecord(blockId, blocks)
      );
    } else {
      this.toggleRecord(blockId, blocks);
    }
  }

  /** Request import — shows confirmation if audio exists */
  _requestImport(blockId, file, blocks) {
    if (this.audioState[blockId] && this.audioState[blockId].blob) {
      this._confirmReplace(
        'Já existe áudio neste bloco. Deseja substituir com o arquivo importado?',
        () => this.importFile(blockId, file, blocks)
      );
    } else {
      this.importFile(blockId, file, blocks);
    }
  }

  /** Show a simple replace confirmation modal */
  _confirmReplace(message, onConfirm) {
    const existing = document.getElementById('replaceConfirmModal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'replaceConfirmModal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal-box">
        <h3 class="modal-title">⚠️ Substituir Áudio</h3>
        <p class="modal-desc">${message}</p>
        <div class="modal-actions">
          <button class="btn btn-ghost" id="_replaceCancel">Cancelar</button>
          <button class="btn btn-danger" id="_replaceConfirm">Substituir</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.classList.add('open');

    modal.querySelector('#_replaceCancel').addEventListener('click', () => modal.remove());
    modal.querySelector('#_replaceConfirm').addEventListener('click', () => {
      modal.remove();
      onConfirm();
    });
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
  }

  async toggleRecord(blockId, blocks) {
    if (this.activeRecorder && this.activeBlockId === blockId) {
      this.activeRecorder.stop();
      return;
    }

    if (this.activeRecorder) {
      showToast('Pare a gravação atual antes de iniciar outra.', 'error');
      return;
    }

    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      showToast('Permissão de microfone negada.', 'error');
      return;
    }

    const chunks = [];
    const mr = new MediaRecorder(this.micStream, { mimeType: this._getBestMime() });
    this.activeRecorder = mr;
    this.activeBlockId = blockId;

    mr.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };

    mr.onstop = async () => {
      const blob = new Blob(chunks, { type: mr.mimeType });
      const url = URL.createObjectURL(blob);

      // Get duration
      let duration = null;
      try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const ab = await blob.arrayBuffer();
        const buf = await audioCtx.decodeAudioData(ab);
        duration = buf.duration;
      } catch (_) {}

      this.audioState[blockId] = { blob, url, duration, savedAt: new Date().toISOString() };
      this.activeRecorder = null;
      this.activeBlockId = null;
      clearInterval(this.timerInterval);
      this.micStream.getTracks().forEach(t => t.stop());
      this.micStream = null;
      this.render(blocks);
      showToast('Gravação concluída!', 'success');
    };

    mr.start();
    this._startTimer(blockId);
    this._updateRecBtn(blockId, true);
    showToast('Gravando... Clique novamente para parar.', 'info');
  }

  _startTimer(blockId) {
    const timerEl = document.getElementById(`timer_${blockId}`);
    if (!timerEl) return;
    timerEl.classList.remove('hidden');
    let secs = 0;
    this.timerInterval = setInterval(() => {
      secs++;
      const m = Math.floor(secs / 60);
      const s = secs % 60;
      timerEl.textContent = `${m}:${String(s).padStart(2, '0')}`;
    }, 1000);
  }

  _updateRecBtn(blockId, isRecording) {
    const btn = this.container.querySelector(`[data-action="record"][data-id="${blockId}"]`);
    if (!btn) return;
    if (isRecording) {
      btn.classList.add('recording');
      btn.innerHTML = '<span class="rec-dot">■</span> Parar';
    } else {
      btn.classList.remove('recording');
      btn.innerHTML = '<span class="rec-dot">●</span> Gravar';
    }
    const status = this.container.querySelector(`[data-status="${blockId}"]`);
    if (status) {
      status.textContent = isRecording ? '● Gravando...' : 'Sem áudio';
      status.className = `rec-status ${isRecording ? 'recording-label' : ''}`;
    }
  }

  async importFile(blockId, file, blocks) {
    if (this.audioState[blockId]) URL.revokeObjectURL(this.audioState[blockId].url);
    const blob = new Blob([await file.arrayBuffer()], { type: file.type });
    const url = URL.createObjectURL(blob);

    let duration = null;
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const ab = await blob.arrayBuffer();
      const buf = await audioCtx.decodeAudioData(ab.slice(0));
      duration = buf.duration;
    } catch (_) {}

    this.audioState[blockId] = { blob, url, duration, savedAt: new Date().toISOString() };
    this.render(blocks);
    showToast('Áudio importado!', 'success');
  }

  _formatDur(sec) {
    if (!sec || isNaN(sec)) return '';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  _getBestMime() {
    const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'];
    for (const t of types) {
      if (MediaRecorder.isTypeSupported(t)) return t;
    }
    return '';
  }

  getAudioState() { return this.audioState; }
  hasAudio(blockId) { return !!(this.audioState[blockId] && this.audioState[blockId].blob); }

  _escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
