// js/modules/libraryUI.js
import { showToast } from '../utils/helpers.js';

/**
 * LibraryUI — modal panel for managing multiple projects.
 * Uses localStorage for metadata and File System Access API for actual files.
 */
export class LibraryUI {
  constructor(projectManager) {
    this.projectManager = projectManager;
    this.onOpenProject = null; // callback(projectData, audioState)
    this._render();
  }

  /** Set callback for when user opens a project */
  setOpenCallback(fn) {
    this.onOpenProject = fn;
  }

  /** Open the library modal */
  open() {
    this._refresh();
    const modal = document.getElementById('libraryModal');
    if (modal) modal.classList.add('open');
  }

  /** Close the library modal */
  close() {
    const modal = document.getElementById('libraryModal');
    if (modal) modal.classList.remove('open');
  }

  /** Create modal HTML */
  _render() {
    const existing = document.getElementById('libraryModal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'libraryModal';
    modal.className = 'library-modal';
    modal.innerHTML = `
      <div class="library-backdrop"></div>
      <div class="library-panel">
        <div class="library-header">
          <h2 class="library-title">
            <span class="library-icon">📚</span> Biblioteca de Projetos
          </h2>
          <button class="btn btn-ghost library-close" id="libraryClose">✕</button>
        </div>
        <div class="library-tabs">
          <button class="lib-tab active" data-tab="andamento">Em Andamento</button>
          <button class="lib-tab" data-tab="finalizados">Finalizados</button>
        </div>
        <div class="library-content" id="libraryContent">
          <div class="lib-loading">Carregando projetos...</div>
        </div>
        <div class="library-footer">
          <button class="btn btn-ghost" id="libOpenFolder">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/></svg>
            Abrir Pasta de Projeto
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    // Events
    modal.querySelector('#libraryClose').addEventListener('click', () => this.close());
    modal.querySelector('.library-backdrop').addEventListener('click', () => this.close());

    // Tabs
    modal.querySelectorAll('.lib-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        modal.querySelectorAll('.lib-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        this._refresh(tab.dataset.tab);
      });
    });

    // Open folder
    modal.querySelector('#libOpenFolder').addEventListener('click', async () => {
      try {
        const result = await this.projectManager.openProject();
        if (result && this.onOpenProject) {
          this.close();
          this.onOpenProject(result.projectData, result.audioState);
          showToast(`Projeto "${result.projectData.name}" aberto!`, 'success');
        }
      } catch (err) {
        showToast(err.message || 'Erro ao abrir projeto.', 'error');
      }
    });
  }

  /** Refresh project list */
  _refresh(activeTab = 'andamento') {
    const content = document.getElementById('libraryContent');
    if (!content) return;

    const projects = this.projectManager.getCachedProjects();
    const filtered = projects.filter(p => {
      if (activeTab === 'finalizados') return p.status === 'finalizado';
      return p.status !== 'finalizado';
    });

    if (filtered.length === 0) {
      content.innerHTML = `
        <div class="lib-empty">
          <div class="lib-empty-icon">${activeTab === 'finalizados' ? '🏆' : '🎙️'}</div>
          <p>${activeTab === 'finalizados' ? 'Nenhum projeto finalizado ainda.' : 'Nenhum projeto em andamento.'}</p>
          ${!this.projectManager.isSupported() ? '<p class="lib-warning">⚠ Seu navegador não suporta abertura de pastas. Projetos são salvos localmente.</p>' : ''}
        </div>
      `;
      return;
    }

    content.innerHTML = filtered.map(p => this._renderProjectCard(p, activeTab)).join('');

    // Bind card actions
    content.querySelectorAll('[data-lib-action]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const action = btn.dataset.libAction;
        const name = btn.dataset.libName;
        this._handleAction(action, name, activeTab);
      });
    });
  }

  _renderProjectCard(project, activeTab) {
    const date = project.savedAt
      ? new Date(project.savedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '—';

    return `
      <div class="lib-card">
        <div class="lib-card-info">
          <div class="lib-card-name">${this._esc(project.name)}</div>
          <div class="lib-card-meta">
            <span>📅 ${date}</span>
            ${project.blockCount ? `<span>📝 ${project.blockCount} blocos</span>` : ''}
          </div>
        </div>
        <div class="lib-card-actions">
          <button class="btn btn-ghost btn-sm" data-lib-action="rename" data-lib-name="${this._esc(project.name)}" title="Renomear">✏️</button>
          ${activeTab === 'andamento'
            ? `<button class="btn btn-ghost btn-sm" data-lib-action="finalize" data-lib-name="${this._esc(project.name)}" title="Mover para Finalizados">🏆</button>`
            : `<button class="btn btn-ghost btn-sm" data-lib-action="reopen" data-lib-name="${this._esc(project.name)}" title="Reabrir">🔄</button>`
          }
          <button class="btn btn-ghost btn-sm" data-lib-action="duplicate" data-lib-name="${this._esc(project.name)}" title="Duplicar">📋</button>
          <button class="btn btn-danger btn-sm" data-lib-action="delete" data-lib-name="${this._esc(project.name)}" title="Excluir">✕</button>
        </div>
      </div>
    `;
  }

  _handleAction(action, name, activeTab) {
    switch (action) {
      case 'rename': {
        const newName = prompt('Novo nome do projeto:', name);
        if (newName && newName.trim() && newName !== name) {
          const projects = this.projectManager.getCachedProjects();
          const idx = projects.findIndex(p => p.name === name);
          if (idx >= 0) {
            projects[idx].name = newName.trim();
            localStorage.setItem('oracao_projects', JSON.stringify(projects));
            this._refresh(activeTab);
            showToast('Projeto renomeado!', 'success');
          }
        }
        break;
      }
      case 'finalize':
        this.projectManager.updateProjectStatus(name, 'finalizado');
        this._refresh(activeTab);
        showToast('Projeto movido para Finalizados!', 'success');
        break;
      case 'reopen':
        this.projectManager.updateProjectStatus(name, 'em-andamento');
        this._refresh(activeTab);
        showToast('Projeto reaberto!', 'success');
        break;
      case 'duplicate': {
        const projects = this.projectManager.getCachedProjects();
        const original = projects.find(p => p.name === name);
        if (original) {
          const copy = { ...original, name: `${original.name} (cópia)`, savedAt: new Date().toISOString() };
          projects.push(copy);
          localStorage.setItem('oracao_projects', JSON.stringify(projects));
          this._refresh(activeTab);
          showToast('Projeto duplicado!', 'success');
        }
        break;
      }
      case 'delete':
        if (confirm(`Excluir o projeto "${name}" da biblioteca? Os arquivos na pasta não serão apagados.`)) {
          this.projectManager.deleteProjectFromCache(name);
          this._refresh(activeTab);
          showToast('Projeto removido da biblioteca.', 'info');
        }
        break;
    }
  }

  _esc(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
}
