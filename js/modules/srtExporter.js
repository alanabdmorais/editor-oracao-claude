// js/modules/srtExporter.js
import { formatSRTTime, downloadBlob } from '../utils/helpers.js';

export class SRTExporter {
  constructor() { this.srtContent = ''; }

  generate(blocks, durations) {
    const lines = [];
    let currentTime = 0, index = 1;
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      const dur = durations[i] || 0;
      if (dur <= 0) continue;
      const startSec = currentTime;
      const endSec = currentTime + dur;
      lines.push(String(index));
      lines.push(`${formatSRTTime(startSec)} --> ${formatSRTTime(endSec)}`);
      lines.push(block.text.trim());
      lines.push('');
      currentTime = endSec;
      index++;
    }
    this.srtContent = lines.join('\n');
    return this.srtContent;
  }

  download(filename = 'oracao.srt') {
    if (!this.srtContent) return;
    const blob = new Blob([this.srtContent], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, filename);
  }

  getContent() { return this.srtContent; }
}
