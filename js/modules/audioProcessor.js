// js/modules/audioProcessor.js
import { createProgress, downloadBlob } from '../utils/helpers.js';

export class AudioProcessor {
  constructor() {
    this.finalBlob = null;
    this.finalUrl = null;
    this.segmentDurations = [];
  }

  async merge(blocks, audioState, waveformManager) {
    const progress = createProgress('Gerando Áudio Final...');
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const sampleRate = audioCtx.sampleRate;
      const trimmedBuffers = [];
      this.segmentDurations = [];

      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i];
        const audio = audioState[block.id];
        progress.update((i / blocks.length) * 60, `Processando bloco ${i + 1} de ${blocks.length}...`);

        if (!audio || !audio.blob) { this.segmentDurations.push(0); continue; }

        let buf = waveformManager.getBuffer(block.id);
        if (!buf) {
          const ab = await audio.blob.arrayBuffer();
          buf = await audioCtx.decodeAudioData(ab);
        }

        const trim = waveformManager.getTrimState(block.id);
        const startSample = Math.floor(trim.startRatio * buf.length);
        const endSample = Math.ceil(trim.endRatio * buf.length);
        const length = endSample - startSample;
        if (length <= 0) { this.segmentDurations.push(0); continue; }

        const trimmed = audioCtx.createBuffer(buf.numberOfChannels, length, buf.sampleRate);
        for (let ch = 0; ch < buf.numberOfChannels; ch++) {
          const src = buf.getChannelData(ch).slice(startSample, endSample);
          trimmed.getChannelData(ch).set(src);
        }
        trimmedBuffers.push(trimmed);
        this.segmentDurations.push(trimmed.duration);
      }

      if (trimmedBuffers.length === 0) { progress.remove(); throw new Error('Nenhum bloco com áudio para concatenar.'); }

      progress.update(65, 'Concatenando blocos...');
      const totalLength = trimmedBuffers.reduce((acc, b) => acc + b.length, 0);
      const numChannels = Math.max(...trimmedBuffers.map(b => b.numberOfChannels));
      const merged = audioCtx.createBuffer(numChannels, totalLength, sampleRate);
      let offset = 0;
      for (const buf of trimmedBuffers) {
        for (let ch = 0; ch < numChannels; ch++) {
          const dest = merged.getChannelData(ch);
          const src = ch < buf.numberOfChannels ? buf.getChannelData(ch) : buf.getChannelData(0);
          dest.set(src, offset);
        }
        offset += buf.length;
      }

      progress.update(80, 'Codificando áudio...');
      let blob;
      try { blob = await this._encodeMP3(merged, sampleRate, progress); }
      catch (e) { console.warn('MP3 fallback to WAV:', e); blob = this._encodeWAV(merged); }

      progress.update(100, 'Concluído!');
      await new Promise(r => setTimeout(r, 400));
      progress.remove();

      if (this.finalUrl) URL.revokeObjectURL(this.finalUrl);
      this.finalBlob = blob;
      this.finalUrl = URL.createObjectURL(blob);
      return { blob: this.finalBlob, url: this.finalUrl, durations: this.segmentDurations };
    } catch (err) { progress.remove(); throw err; }
  }

  async _encodeMP3(buffer, sampleRate, progress) {
    if (!window.lamejs) await this._loadScript('https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js');
    const channels = buffer.numberOfChannels;
    const mp3Encoder = new window.lamejs.Mp3Encoder(channels, sampleRate, 128);
    const mp3Data = [];
    const toInt16 = (f32) => { const i16 = new Int16Array(f32.length); for (let i = 0; i < f32.length; i++) i16[i] = Math.max(-32768, Math.min(32767, f32[i] * 32767)); return i16; };
    const CHUNK = 1152;
    const left = toInt16(buffer.getChannelData(0));
    const right = channels > 1 ? toInt16(buffer.getChannelData(1)) : left;
    const totalChunks = Math.ceil(left.length / CHUNK);
    for (let i = 0; i < left.length; i += CHUNK) {
      const ci = Math.floor(i / CHUNK);
      if (ci % 50 === 0) { const pct = 80 + (ci / totalChunks) * 18; progress.update(pct, `Codificando MP3... ${Math.round(pct)}%`); await new Promise(r => setTimeout(r, 0)); }
      const lc = left.subarray(i, i + CHUNK), rc = right.subarray(i, i + CHUNK);
      const enc = channels > 1 ? mp3Encoder.encodeBuffer(lc, rc) : mp3Encoder.encodeBuffer(lc);
      if (enc.length > 0) mp3Data.push(new Int8Array(enc));
    }
    const flushed = mp3Encoder.flush();
    if (flushed.length > 0) mp3Data.push(new Int8Array(flushed));
    return new Blob(mp3Data, { type: 'audio/mp3' });
  }

  _encodeWAV(buffer) {
    const nc = buffer.numberOfChannels, sr = buffer.sampleRate, bps = 16, ns = buffer.length;
    const ba = nc * bps / 8, br = sr * ba, ds = ns * ba;
    const ab = new ArrayBuffer(44 + ds); const view = new DataView(ab);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
    ws(0,'RIFF'); view.setUint32(4,36+ds,true); ws(8,'WAVE'); ws(12,'fmt ');
    view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,nc,true);
    view.setUint32(24,sr,true); view.setUint32(28,br,true); view.setUint16(32,ba,true);
    view.setUint16(34,bps,true); ws(36,'data'); view.setUint32(40,ds,true);
    let offset = 44;
    for (let i = 0; i < ns; i++) for (let ch = 0; ch < nc; ch++) {
      const s = buffer.getChannelData(ch)[i];
      view.setInt16(offset, Math.max(-32768, Math.min(32767, s * 32767)), true);
      offset += 2;
    }
    return new Blob([ab], { type: 'audio/wav' });
  }

  _loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(`Failed: ${src}`)); document.head.appendChild(s); });
  }

  download() {
    if (!this.finalBlob) return;
    const ext = this.finalBlob.type.includes('mp3') ? 'mp3' : 'wav';
    downloadBlob(this.finalBlob, `oracao_final.${ext}`);
  }

  getFinalUrl() { return this.finalUrl; }
  getFinalBlob() { return this.finalBlob; }
  getDurations() { return this.segmentDurations; }
}
