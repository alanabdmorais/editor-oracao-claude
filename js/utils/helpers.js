// js/utils/helpers.js

export function formatTime(sec) {
  if (isNaN(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.round((sec % 1) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function formatSRTTime(sec) {
  if (isNaN(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.round((sec % 1) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function showToast(msg, type = 'info') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(el._timer);
  el._timer = setTimeout(() => {
    el.className = 'toast';
  }, 3000);
}

export function splitIntoBlocks(text) {
  const raw = text
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
  return raw.length > 0 ? raw : [text.trim()];
}

export function createProgress(label) {
  const el = document.createElement('div');
  el.className = 'progress-overlay';
  el.innerHTML = `
    <div class="progress-box">
      <div class="progress-label">${label}</div>
      <div class="progress-bar-wrap">
        <div class="progress-bar-fill" id="_pbFill" style="width:0%"></div>
      </div>
      <div class="progress-sub" id="_pbSub"></div>
    </div>
  `;
  document.body.appendChild(el);
  const fill = el.querySelector('#_pbFill');
  const sub = el.querySelector('#_pbSub');
  return {
    el,
    update(pct, text = '') {
      fill.style.width = `${Math.min(100, pct)}%`;
      sub.textContent = text;
    },
    remove() { el.remove(); }
  };
}

export function readFileAsArrayBuffer(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = e => res(e.target.result);
    fr.onerror = () => rej(new Error('FileReader error'));
    fr.readAsArrayBuffer(file);
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function clamp(val, min, max) {
  return Math.min(Math.max(val, min), max);
}

export function uid() {
  return Math.random().toString(36).slice(2, 9);
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
