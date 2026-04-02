// js/main.js
import { BlocksManager } from './modules/blocksManager.js';
import { Recorder } from './modules/recorder.js';
import { WaveformManager } from './modules/waveformManager.js';
import { WaveformControls } from './modules/waveformControls.js';
import { AudioProcessor } from './modules/audioProcessor.js';
import { SRTExporter } from './modules/srtExporter.js';
import { UndoManager } from './modules/undoManager.js';
import { ProjectManager } from './modules/projectManager.js';
import { LibraryUI } from './modules/libraryUI.js';
import { showToast, formatTime } from './utils/helpers.js';

// ==============================
// INIT MODULES
// ==============================
const blocksManager = new BlocksManager();
const recorder = new Recorder();
const waveformManager = new WaveformManager();
const waveformControls = new WaveformControls(waveformManager);
const audioProcessor = new AudioProcessor();
const srtExporter = new SRTExporter();
const undoManager = new UndoManager();
const projectManager = new ProjectManager();
const libraryUI = new LibraryUI(projectManager);

// Attach undo manager to blocksManager
blocksManager.setUndoManager(undoManager);

// ==============================
// TAB NAVIGATION
// ==============================
let currentTab = 1;

function goToTab(n) {
  // Guard: prevent going forward if data missing
  if (n > currentTab) {
    if (!canNavigateTo(n)) return;
  }

  document.querySelectorAll('.step-panel').forEach(p => p.classList.remove('active'));
  document.getElementById(`step${n}`)?.classList.add('active');

  document.querySelectorAll('.tab-btn').forEach(btn => {
    const t = parseInt(btn.dataset.tab);
    btn.classList.remove('active', 'done');
    if (t === n) btn.classList.add('active');
    else if (t < n) btn.classList.add('done');
  });

  // Side effects when entering tabs
  if (n === 2) {
    blocksManager.render();
  }
  if (n === 3) {
    recorder.render(blocksManager.getBlocks());
  }
  if (n === 4) {
    const blocks = blocksManager.getBlocks();
    const audioState = recorder.getAudioState();
    waveformManager.render(blocks, audioState, waveformControls);
  }
  if (n === 5) {
    buildBlocksSummary(blocksManager.getBlocks());
    generateSRT();
  }

  currentTab = n;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function canNavigateTo(n) {
  if (n >= 2) {
    if (!document.getElementById('scriptInput').value.trim()) {
      showToast('Digite o roteiro antes de continuar.', 'error');
      return false;
    }
  }
  if (n >= 3) {
    if (blocksManager.getBlocks().length === 0) {
      showToast('Adicione pelo menos um bloco.', 'error');
      return false;
    }
  }
  if (n >= 4) {
    const blocks = blocksManager.getBlocks();
    const allMissing = blocks.every(b => !recorder.hasAudio(b.id));
    if (allMissing) {
      showToast('Grave ou importe pelo menos um áudio.', 'error');
      return false;
    }
    const missing = blocks.filter(b => !recorder.hasAudio(b.id));
    if (missing.length > 0) {
      showToast(`${missing.length} bloco(s) sem áudio serão ignorados.`, 'info');
    }
  }
  return true;
}

// Bind tab buttons
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const n = parseInt(btn.dataset.tab);
    goToTab(n);
  });
});

// ==============================
// STEP 1: Roteiro
// ==============================
const scriptInput = document.getElementById('scriptInput');
const charCount = document.getElementById('charCount');

scriptInput.addEventListener('input', () => {
  charCount.textContent = scriptInput.value.length;
});

document.getElementById('goToStep2').addEventListener('click', () => {
  const text = scriptInput.value.trim();
  if (!text) {
    showToast('Digite o roteiro antes de continuar.', 'error');
    return;
  }
  const prevBlocks = blocksManager.getBlocks().map(b => ({ ...b }));
  blocksManager.loadFromText(text);
  undoManager.push({
    type: 'loadFromText',
    description: 'Dividir em blocos',
    undo: () => {
      blocksManager.blocks = prevBlocks;
      blocksManager.render();
    }
  });
  goToTab(2);
});

// ==============================
// STEP 2: Blocks Controls
// ==============================
document.getElementById('autoSplitBtn').addEventListener('click', () => {
  const text = scriptInput.value.trim();
  if (!text) { showToast('Sem roteiro para dividir.', 'error'); return; }
  const prevBlocks = blocksManager.getBlocks().map(b => ({ ...b }));
  blocksManager.loadFromText(text);
  undoManager.push({
    type: 'autoSplit',
    description: 'Auto-dividir blocos',
    undo: () => {
      blocksManager.blocks = prevBlocks;
      blocksManager.render();
    }
  });
  showToast('Blocos atualizados!', 'success');
});

document.getElementById('addBlockBtn').addEventListener('click', () => {
  blocksManager.addBlock('');
  showToast('Bloco adicionado.', 'info');
});

// ==============================
// STEP 5: Merge Audio
// ==============================
document.getElementById('mergeAudioBtn').addEventListener('click', async () => {
  const blocks = blocksManager.getBlocks();
  const audioState = recorder.getAudioState();

  try {
    const result = await audioProcessor.merge(blocks, audioState, waveformManager);

    const preview = document.getElementById('finalAudioPreview');
    preview.innerHTML = `
      <div class="preview-icon">🎙️</div>
      <p><strong>Áudio final gerado com sucesso!</strong></p>
      <audio controls src="${result.url}" style="width:100%;margin-top:16px;"></audio>
    `;

    document.getElementById('downloadAudioBtn').classList.remove('hidden');
    showToast('Áudio final pronto!', 'success');
  } catch (err) {
    showToast(err.message || 'Erro ao gerar áudio.', 'error');
    console.error(err);
  }
});

document.getElementById('downloadAudioBtn').addEventListener('click', () => {
  audioProcessor.download();
  showToast('Download iniciado!', 'success');
});

// ==============================
// STEP 5: SRT Export
// ==============================
document.getElementById('generateSrtBtn').addEventListener('click', () => {
  generateSRT();
});

document.getElementById('downloadSrtBtn').addEventListener('click', () => {
  srtExporter.download('oracao.srt');
  showToast('Arquivo SRT baixado!', 'success');
});

function generateSRT() {
  const blocks = blocksManager.getBlocks();
  const durations = audioProcessor.getDurations();

  if (durations.length === 0) {
    const fallbackDurations = blocks.map(b => {
      const buf = waveformManager.getBuffer(b.id);
      if (!buf) return 0;
      const trim = waveformManager.getTrimState(b.id);
      return (trim.endRatio - trim.startRatio) * buf.duration;
    });
    const content = srtExporter.generate(blocks, fallbackDurations);
    document.getElementById('srtPreview').textContent = content || '(nenhum bloco com áudio)';
  } else {
    const content = srtExporter.generate(blocks, durations);
    document.getElementById('srtPreview').textContent = content || '(nenhum bloco com áudio)';
  }

  document.getElementById('downloadSrtBtn').classList.remove('hidden');
}

// ==============================
// BLOCKS SUMMARY (Step 5)
// ==============================
function buildBlocksSummary(blocks) {
  const container = document.getElementById('blocksSummary');
  container.innerHTML = '';
  blocks.forEach((block, i) => {
    const hasAudio = recorder.hasAudio(block.id);
    const trim = waveformManager.getTrimState(block.id);
    const buf = waveformManager.getBuffer(block.id);
    let durText = '—';
    if (hasAudio && buf) {
      const dur = (trim.endRatio - trim.startRatio) * buf.duration;
      durText = formatTime(dur);
    }
    const item = document.createElement('div');
    item.className = 'blocks-summary-item';
    item.innerHTML = `
      <span class="summary-num">${i + 1}</span>
      <span class="summary-text">${escapeHtml(block.text)}</span>
      <span class="summary-dur">${durText}</span>
      <span class="summary-status">${hasAudio ? '✓' : '⚠'}</span>
    `;
    container.appendChild(item);
  });
}

// ==============================
// UNDO BUTTON
// ==============================
document.getElementById('undoBtn').addEventListener('click', () => {
  undoManager.undo();
  showToast('Ação desfeita.', 'info');
});

// ==============================
// SAVE PROJECT
// ==============================
document.getElementById('saveBtn').addEventListener('click', () => {
  const modal = document.getElementById('saveModal');
  const input = document.getElementById('projectNameInput');
  input.value = projectManager.getProjectName() || '';
  modal.classList.remove('hidden');
  input.focus();
});

document.getElementById('saveModalCancel').addEventListener('click', () => {
  document.getElementById('saveModal').classList.add('hidden');
});

document.getElementById('saveModalConfirm').addEventListener('click', async () => {
  const name = document.getElementById('projectNameInput').value.trim();
  if (!name) { showToast('Digite um nome para o projeto.', 'error'); return; }
  document.getElementById('saveModal').classList.add('hidden');

  try {
    const data = {
      projectName: name,
      blocks: blocksManager.getBlocks(),
      audioState: recorder.getAudioState(),
      trimState: waveformManager.trimState,
      status: 'em-andamento'
    };
    const result = await projectManager.saveProject(data, waveformManager);
    if (result && result.success) {
      document.getElementById('projectNameDisplay').textContent = name;
      showToast(`Projeto "${name}" salvo!`, 'success');
    } else if (result && !result.aborted) {
      showToast('Não foi possível salvar.', 'error');
    }
  } catch (err) {
    showToast(err.message || 'Erro ao salvar.', 'error');
  }
});

// ==============================
// OPEN PROJECT
// ==============================
document.getElementById('openBtn').addEventListener('click', async () => {
  try {
    const result = await projectManager.openProject();
    if (!result) return;
    const { projectData, audioState } = result;

    // Restore blocks
    blocksManager.blocks = projectData.blocks.map(b => ({ id: b.id, text: b.text }));
    blocksManager.render();

    // Restore audio
    Object.assign(recorder.audioState, audioState);

    // Restore trim state
    if (projectData.blocks) {
      projectData.blocks.forEach(b => {
        if (b.trim) waveformManager.trimState[b.id] = b.trim;
      });
    }

    // Restore script text
    if (projectData.blocks) {
      const fullText = projectData.blocks.map(b => b.text).join('\n');
      document.getElementById('scriptInput').value = fullText;
      document.getElementById('charCount').textContent = fullText.length;
    }

    document.getElementById('projectNameDisplay').textContent = projectData.name || '—';
    undoManager.clear();
    goToTab(1);
    showToast(`Projeto "${projectData.name}" carregado!`, 'success');
  } catch (err) {
    showToast(err.message || 'Erro ao abrir projeto.', 'error');
  }
});

// ==============================
// LIBRARY
// ==============================
document.getElementById('libraryBtn').addEventListener('click', () => {
  libraryUI.open();
});

libraryUI.setOpenCallback(async (projectData, audioState) => {
  blocksManager.blocks = projectData.blocks.map(b => ({ id: b.id, text: b.text }));
  blocksManager.render();
  Object.assign(recorder.audioState, audioState);
  const fullText = projectData.blocks?.map(b => b.text).join('\n') || '';
  document.getElementById('scriptInput').value = fullText;
  document.getElementById('charCount').textContent = fullText.length;
  document.getElementById('projectNameDisplay').textContent = projectData.name || '—';
  undoManager.clear();
  goToTab(1);
});

// ==============================
// RESTART
// ==============================
document.getElementById('restartBtn').addEventListener('click', () => {
  if (!confirm('Recomeçar do início? Todos os dados serão perdidos.')) return;
  location.reload();
});

// ==============================
// HELPERS
// ==============================
function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Init
goToTab(1);
