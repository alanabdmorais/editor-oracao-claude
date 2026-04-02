// js/modules/waveformManager.js
import { formatTime, clamp } from '../utils/helpers.js';

/**
 * WaveformManager — renders waveforms on canvas and handles trim markers.
 * Now integrates with WaveformControls for enhanced playback.
 */
export class WaveformManager {
  constructor() {
    this.trimState = {};
    this.container = document.getElementById('waveformBlocks');
    this._decodedBuffers = {};
  }

  /** Render waveform editor for all blocks that have audio */
  async render(blocks, audioState, waveformControls = null) {
    this.container.innerHTML = '';
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      const audio = audioState[block.id];

      const div = document.createElement('div');
      div.className = 'waveform-block';
      div.dataset.id = block.id;
      div.id = `waveformBlock_${block.id}`;

      if (!audio || !audio.blob) {
        div.innerHTML = `
          <div class="waveform-block-header">
            <div class="waveform-block-text">${this._escapeHtml(block.text)}</div>
            <span class="waveform-block-badge">${i + 1}</span>
          </div>
          <div class="no-audio-msg">⚠ Sem áudio — volte e grave este bloco</div>
        `;
        this.container.appendChild(div);
        continue;
      }

      // Decode audio
      let buffer;
      if (this._decodedBuffers[block.id]) {
        buffer = this._decodedBuffers[block.id];
      } else {
        try {
          const ab = await audio.blob.arrayBuffer();
          buffer = await audioCtx.decodeAudioData(ab);
          this._decodedBuffers[block.id] = buffer;
        } catch (e) {
          div.innerHTML = `
            <div class="waveform-block-header">
              <div class="waveform-block-text">${this._escapeHtml(block.text)}</div>
              <span class="waveform-block-badge">${i + 1}</span>
            </div>
            <div class="no-audio-msg">⚠ Erro ao decodificar áudio</div>
          `;
          this.container.appendChild(div);
          continue;
        }
      }

      // Init trim state (restore saved if exists)
      if (!this.trimState[block.id]) {
        this.trimState[block.id] = { startRatio: 0, endRatio: 1 };
      }

      const duration = buffer.duration;
      const canvasId = `waveCanvas_${block.id}`;

      div.innerHTML = `
        <div class="waveform-block-header">
          <div class="waveform-block-text">${this._escapeHtml(block.text)}</div>
          <span class="waveform-block-badge">${i + 1}</span>
        </div>
        <div class="waveform-times">
          <span id="startTime_${block.id}">${formatTime(0)}</span>
          <span style="color:var(--text-dim);font-size:0.7rem">Duração: <span id="durDisplay_${block.id}">${formatTime(duration)}</span></span>
          <span id="endTime_${block.id}">${formatTime(duration)}</span>
        </div>
        <div class="waveform-container trim-zone" id="trimZone_${block.id}">
          <canvas id="${canvasId}" class="waveform-canvas"></canvas>
          <div class="trim-overlay-left" id="overlayL_${block.id}" style="width:0%"></div>
          <div class="trim-overlay-right" id="overlayR_${block.id}" style="width:0%"></div>
          <div class="trim-handle start" id="handleS_${block.id}" style="left:0%"></div>
          <div class="trim-handle end" id="handleE_${block.id}" style="right:0%;left:auto"></div>
        </div>
        <div class="waveform-controls">
          <button class="btn btn-ghost" id="playBtn_${block.id}" data-play="${block.id}">▶ Reproduzir</button>
          <button class="btn btn-ghost" id="previewBtn_${block.id}" data-preview="${block.id}">✂ Pré-visualizar Corte</button>
          <button class="btn btn-ghost" id="resetBtn_${block.id}" data-reset="${block.id}">↺ Resetar</button>
          <span class="trim-info" id="trimInfo_${block.id}">
            ${formatTime(0)} → ${formatTime(duration)}
          </span>
        </div>
      `;

      this.container.appendChild(div);

      this._drawWaveform(canvasId, buffer, block.id);
      this._setupTrimHandles(block.id, duration);
      this._setupBasicPlayback(block.id, buffer, duration);

      // Attach enhanced controls if provided
      if (waveformControls) {
        waveformControls.attachToBlock(block.id, buffer, duration);
      }
    }
  }

  _drawWaveform(canvasId, buffer, blockId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const container = canvas.parentElement;
    canvas.width = container.offsetWidth || 800;
    canvas.height = container.offsetHeight || 90;

    const ctx = canvas.getContext('2d');
    const data = buffer.getChannelData(0);
    const width = canvas.width;
    const height = canvas.height;
    const step = Math.ceil(data.length / width);
    const amp = height / 2;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#1b1624';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(90,80,112,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, amp);
    ctx.lineTo(width, amp);
    ctx.stroke();

    for (let x = 0; x < width; x++) {
      let min = 1, max = -1;
      for (let j = 0; j < step; j++) {
        const idx = x * step + j;
        if (idx < data.length) {
          const v = data[idx];
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }

      const ratio = x / width;
      const trim = this.trimState[blockId] || { startRatio: 0, endRatio: 1 };
      const inRange = ratio >= trim.startRatio && ratio <= trim.endRatio;

      const t = Math.abs(max - min) / 2;
      if (inRange) {
        const r = Math.round(123 + (201 - 123) * t);
        const g = Math.round(94 + (168 - 94) * t);
        const b = Math.round(167 + (76 - 167) * t);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
      } else {
        ctx.fillStyle = 'rgba(80,60,100,0.4)';
      }

      ctx.fillRect(x, (1 + min) * amp, 1, Math.max(1, (max - min) * amp));
    }

    canvas._blockId = blockId;
    canvas._buffer = buffer;
  }

  _redrawWaveform(blockId) {
    const canvas = document.getElementById(`waveCanvas_${blockId}`);
    if (canvas && canvas._buffer) {
      this._drawWaveform(`waveCanvas_${blockId}`, canvas._buffer, blockId);
    }
  }

  _setupTrimHandles(blockId, duration) {
    const zone = document.getElementById(`trimZone_${blockId}`);
    const handleS = document.getElementById(`handleS_${blockId}`);
    const handleE = document.getElementById(`handleE_${blockId}`);
    if (!zone || !handleS || !handleE) return;

    let dragging = null;

    const updateUI = () => {
      const trim = this.trimState[blockId];
      const startPct = trim.startRatio * 100;
      const endPct = trim.endRatio * 100;

      handleS.style.left = `${startPct}%`;
      handleE.style.left = `${endPct}%`;

      document.getElementById(`overlayL_${blockId}`).style.width = `${startPct}%`;
      document.getElementById(`overlayR_${blockId}`).style.width = `${100 - endPct}%`;

      const startSec = trim.startRatio * duration;
      const endSec = trim.endRatio * duration;
      const trimDur = endSec - startSec;

      document.getElementById(`startTime_${blockId}`).textContent = formatTime(startSec);
      document.getElementById(`endTime_${blockId}`).textContent = formatTime(endSec);
      document.getElementById(`durDisplay_${blockId}`).textContent = formatTime(trimDur);
      document.getElementById(`trimInfo_${blockId}`).textContent =
        `${formatTime(startSec)} → ${formatTime(endSec)}`;

      this._redrawWaveform(blockId);
    };

    const onMove = (e) => {
      if (!dragging) return;
      e.preventDefault();
      const rect = zone.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      const trim = this.trimState[blockId];

      if (dragging === 'start') {
        trim.startRatio = clamp(ratio, 0, trim.endRatio - 0.01);
      } else {
        trim.endRatio = clamp(ratio, trim.startRatio + 0.01, 1);
      }
      updateUI();
    };

    const onUp = () => { dragging = null; };

    handleS.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); dragging = 'start'; });
    handleE.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); dragging = 'end'; });
    handleS.addEventListener('touchstart', () => { dragging = 'start'; }, { passive: true });
    handleE.addEventListener('touchstart', () => { dragging = 'end'; }, { passive: true });

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onUp);

    updateUI();
  }

  /** Basic playback (fallback if WaveformControls not used) */
  _setupBasicPlayback(blockId, buffer, duration) {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    let source = null;

    const stopSource = () => {
      if (source) { try { source.stop(); } catch (_) {} source = null; }
    };

    document.getElementById(`playBtn_${blockId}`)?.addEventListener('click', () => {
      stopSource();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(audioCtx.destination);
      source.start();
      source.onended = () => source = null;
    });

    document.getElementById(`previewBtn_${blockId}`)?.addEventListener('click', () => {
      stopSource();
      const trim = this.trimState[blockId] || { startRatio: 0, endRatio: 1 };
      const start = trim.startRatio * duration;
      const dur = (trim.endRatio - trim.startRatio) * duration;
      if (audioCtx.state === 'suspended') audioCtx.resume();
      source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(audioCtx.destination);
      source.start(0, start, dur);
      source.onended = () => source = null;
    });

    document.getElementById(`resetBtn_${blockId}`)?.addEventListener('click', () => {
      stopSource();
      this.trimState[blockId] = { startRatio: 0, endRatio: 1 };
      this._setupTrimHandles(blockId, duration);
    });
  }

  getTrimState(blockId) {
    return this.trimState[blockId] || { startRatio: 0, endRatio: 1 };
  }

  getBuffer(blockId) {
    return this._decodedBuffers[blockId] || null;
  }

  _escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
