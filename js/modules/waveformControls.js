// js/modules/waveformControls.js
import { formatTime, showToast } from '../utils/helpers.js';

/**
 * WaveformControls — Play/Pause, ±5s, animated cursor, preview, save trim.
 * Works alongside WaveformManager's canvas-based waveform.
 */
export class WaveformControls {
  constructor(waveformManager) {
    this.waveformManager = waveformManager;
    this._players = {}; // blockId -> { audioCtx, source, startedAt, pausedAt, isPlaying, duration }
  }

  /**
   * Attach enhanced controls to a waveform block.
   * Called after WaveformManager renders each block.
   * @param {string} blockId
   * @param {AudioBuffer} buffer
   * @param {number} duration
   */
  attachToBlock(blockId, buffer, duration) {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    this._players[blockId] = {
      audioCtx,
      source: null,
      buffer,
      duration,
      startedAt: 0,
      pausedAt: 0,
      isPlaying: false,
      animFrame: null
    };

    this._enhanceControls(blockId, duration);
    this._setupCursor(blockId, duration);
    this._setupSaveTrim(blockId, buffer, duration);
    this._setupWaveformClick(blockId, duration);
  }

  /** Replace/augment the basic play button with Play/Pause + ±5s */
  _enhanceControls(blockId, duration) {
    const controlsDiv = document.querySelector(`#waveformBlock_${blockId} .waveform-controls`) ||
                        document.querySelector(`.waveform-block[data-id="${blockId}"] .waveform-controls`);

    // Find the existing controls container by the playBtn
    const playBtn = document.getElementById(`playBtn_${blockId}`);
    if (!playBtn) return;
    const container = playBtn.parentElement;

    // Replace old play button with enhanced controls
    const enhancedControls = document.createElement('div');
    enhancedControls.className = 'wf-playback-controls';
    enhancedControls.innerHTML = `
      <button class="btn btn-ghost btn-icon-sm" id="backBtn_${blockId}" title="Retroceder 5s">⏪ -5s</button>
      <button class="btn btn-ghost btn-icon-play" id="playPauseBtn_${blockId}" title="Play/Pause">▶ Play</button>
      <button class="btn btn-ghost btn-icon-sm" id="fwdBtn_${blockId}" title="Avançar 5s">+5s ⏩</button>
      <span class="wf-cursor-time" id="cursorTime_${blockId}">0:00.000</span>
    `;

    // Insert before the old play button
    container.insertBefore(enhancedControls, playBtn);
    playBtn.remove(); // remove old play

    // Bind
    document.getElementById(`playPauseBtn_${blockId}`)?.addEventListener('click', () => {
      this._togglePlayPause(blockId);
    });
    document.getElementById(`backBtn_${blockId}`)?.addEventListener('click', () => {
      this._seek(blockId, -5);
    });
    document.getElementById(`fwdBtn_${blockId}`)?.addEventListener('click', () => {
      this._seek(blockId, 5);
    });

    // Override preview button to use our player
    const previewBtn = document.getElementById(`previewBtn_${blockId}`);
    if (previewBtn) {
      const newPreview = previewBtn.cloneNode(true);
      previewBtn.replaceWith(newPreview);
      newPreview.addEventListener('click', () => this._playTrimPreview(blockId));
    }
  }

  _togglePlayPause(blockId) {
    const p = this._players[blockId];
    if (!p) return;

    if (p.isPlaying) {
      this._pause(blockId);
    } else {
      this._play(blockId, p.pausedAt);
    }
  }

  _play(blockId, fromTime = 0) {
    const p = this._players[blockId];
    if (!p || p.isPlaying) return;

    if (p.audioCtx.state === 'suspended') p.audioCtx.resume();

    p.source = p.audioCtx.createBufferSource();
    p.source.buffer = p.buffer;
    p.source.connect(p.audioCtx.destination);
    p.source.start(0, fromTime);
    p.startedAt = p.audioCtx.currentTime - fromTime;
    p.isPlaying = true;

    p.source.onended = () => {
      if (p.isPlaying) {
        p.isPlaying = false;
        p.pausedAt = 0;
        this._updatePlayBtn(blockId, false);
        this._stopCursor(blockId);
      }
    };

    this._updatePlayBtn(blockId, true);
    this._startCursor(blockId);
  }

  _pause(blockId) {
    const p = this._players[blockId];
    if (!p || !p.isPlaying) return;

    p.pausedAt = p.audioCtx.currentTime - p.startedAt;
    try { p.source.stop(); } catch (_) {}
    p.source = null;
    p.isPlaying = false;

    this._updatePlayBtn(blockId, false);
    this._stopCursor(blockId);
  }

  _seek(blockId, deltaSec) {
    const p = this._players[blockId];
    if (!p) return;

    const wasPlaying = p.isPlaying;
    if (wasPlaying) this._pause(blockId);

    p.pausedAt = Math.max(0, Math.min(p.duration, p.pausedAt + deltaSec));
    this._updateCursorTime(blockId, p.pausedAt);

    if (wasPlaying) this._play(blockId, p.pausedAt);
  }

  _playTrimPreview(blockId) {
    const p = this._players[blockId];
    if (!p) return;

    if (p.isPlaying) this._pause(blockId);

    const trim = this.waveformManager.getTrimState(blockId);
    const start = trim.startRatio * p.duration;
    const dur = (trim.endRatio - trim.startRatio) * p.duration;

    if (p.audioCtx.state === 'suspended') p.audioCtx.resume();

    p.source = p.audioCtx.createBufferSource();
    p.source.buffer = p.buffer;
    p.source.connect(p.audioCtx.destination);
    p.source.start(0, start, dur);
    p.startedAt = p.audioCtx.currentTime - start;
    p.isPlaying = true;
    p.source.onended = () => {
      p.isPlaying = false;
      p.pausedAt = start;
      this._updatePlayBtn(blockId, false);
      this._stopCursor(blockId);
    };

    this._updatePlayBtn(blockId, true);
    this._startCursor(blockId);
  }

  _updatePlayBtn(blockId, isPlaying) {
    const btn = document.getElementById(`playPauseBtn_${blockId}`);
    if (!btn) return;
    btn.textContent = isPlaying ? '⏸ Pause' : '▶ Play';
    btn.classList.toggle('active', isPlaying);
  }

  /** Animated cursor */
  _setupCursor(blockId, duration) {
    const zone = document.getElementById(`trimZone_${blockId}`);
    if (!zone) return;

    // Create cursor line element
    const cursor = document.createElement('div');
    cursor.id = `cursor_${blockId}`;
    cursor.className = 'wf-cursor';
    zone.appendChild(cursor);
  }

  _startCursor(blockId) {
    const p = this._players[blockId];
    if (!p) return;

    const tick = () => {
      if (!p.isPlaying) return;
      const currentTime = p.audioCtx.currentTime - p.startedAt;
      const ratio = Math.min(currentTime / p.duration, 1);

      const cursor = document.getElementById(`cursor_${blockId}`);
      if (cursor) cursor.style.left = `${ratio * 100}%`;

      this._updateCursorTime(blockId, currentTime);

      p.animFrame = requestAnimationFrame(tick);
    };

    p.animFrame = requestAnimationFrame(tick);
  }

  _stopCursor(blockId) {
    const p = this._players[blockId];
    if (p && p.animFrame) {
      cancelAnimationFrame(p.animFrame);
      p.animFrame = null;
    }
  }

  _updateCursorTime(blockId, seconds) {
    const el = document.getElementById(`cursorTime_${blockId}`);
    if (el) el.textContent = formatTime(seconds);

    const ratio = Math.min(seconds / (this._players[blockId]?.duration || 1), 1);
    const cursor = document.getElementById(`cursor_${blockId}`);
    if (cursor) cursor.style.left = `${ratio * 100}%`;
  }

  /** Click on waveform to seek */
  _setupWaveformClick(blockId, duration) {
    const zone = document.getElementById(`trimZone_${blockId}`);
    if (!zone) return;

    zone.addEventListener('click', (e) => {
      // Don't interfere with handle dragging
      if (e.target.classList.contains('trim-handle')) return;

      const rect = zone.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const seekTime = ratio * duration;

      const p = this._players[blockId];
      if (!p) return;

      const wasPlaying = p.isPlaying;
      if (wasPlaying) this._pause(blockId);
      p.pausedAt = seekTime;
      this._updateCursorTime(blockId, seekTime);
      if (wasPlaying) this._play(blockId, seekTime);
    });
  }

  /** Save trim: replace audio with trimmed version */
  _setupSaveTrim(blockId, buffer, duration) {
    const resetBtn = document.getElementById(`resetBtn_${blockId}`);
    if (!resetBtn) return;

    const parent = resetBtn.parentElement;

    const saveBtn = document.createElement('button');
    saveBtn.className = 'btn btn-primary';
    saveBtn.id = `saveTrimBtn_${blockId}`;
    saveBtn.innerHTML = '💾 Salvar Corte';
    saveBtn.title = 'Substitui o áudio pelo trecho cortado permanentemente';

    parent.appendChild(saveBtn);

    saveBtn.addEventListener('click', () => {
      const confirmed = confirm('Isso vai substituir o áudio atual pelo trecho cortado permanentemente. Confirmar?');
      if (!confirmed) return;

      const trim = this.waveformManager.getTrimState(blockId);
      const startSample = Math.floor(trim.startRatio * buffer.length);
      const endSample = Math.ceil(trim.endRatio * buffer.length);
      const newLength = endSample - startSample;

      if (newLength <= 0) {
        showToast('Trecho inválido — ajuste os marcadores.', 'error');
        return;
      }

      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const newBuf = audioCtx.createBuffer(buffer.numberOfChannels, newLength, buffer.sampleRate);
      for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
        newBuf.getChannelData(ch).set(buffer.getChannelData(ch).slice(startSample, endSample));
      }

      // Update decoded buffer in WaveformManager
      this.waveformManager._decodedBuffers[blockId] = newBuf;
      this.waveformManager.trimState[blockId] = { startRatio: 0, endRatio: 1 };

      // Update player
      const p = this._players[blockId];
      if (p) {
        if (p.isPlaying) this._pause(blockId);
        p.buffer = newBuf;
        p.duration = newBuf.duration;
        p.pausedAt = 0;
      }

      // Redraw waveform
      this.waveformManager._drawWaveform(`waveCanvas_${blockId}`, newBuf, blockId);

      showToast('Corte salvo! Áudio atualizado.', 'success');
    });
  }

  /** Stop all playback */
  stopAll() {
    Object.keys(this._players).forEach(id => {
      if (this._players[id].isPlaying) this._pause(id);
    });
  }
}
