// js/modules/projectManager.js

/**
 * ProjectManager — handles saving and loading projects via File System Access API.
 * Falls back to localStorage for metadata when API is unavailable.
 */
export class ProjectManager {
  constructor() {
    this.projectHandle = null; // FileSystemDirectoryHandle
    this.projectName = null;
    this.hasFileSystemAccess = 'showDirectoryPicker' in window;
  }

  /** Returns true if File System Access API is supported */
  isSupported() {
    return this.hasFileSystemAccess;
  }

  /** Returns current project name */
  getProjectName() {
    return this.projectName;
  }

  /**
   * Save project to a folder.
   * @param {Object} data - { blocks, audioState, trimState, projectName }
   * @param {WaveformManager} waveformManager
   */
  async saveProject(data, waveformManager) {
    if (!this.hasFileSystemAccess) {
      return this._saveToLocalStorage(data);
    }

    try {
      // If no handle, ask user to pick folder
      if (!this.projectHandle) {
        this.projectHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        this.projectName = this.projectHandle.name;
      }

      // Build project JSON (without audio blobs – stored separately)
      const projectData = {
        version: '1.0',
        name: this.projectName,
        savedAt: new Date().toISOString(),
        status: data.status || 'em-andamento',
        blocks: data.blocks.map(b => ({
          id: b.id,
          text: b.text,
          hasAudio: !!(data.audioState && data.audioState[b.id]),
          audioFilename: data.audioState && data.audioState[b.id] ? `audio_${b.id}.webm` : null,
          trim: waveformManager ? waveformManager.getTrimState(b.id) : { startRatio: 0, endRatio: 1 },
          lastEdited: new Date().toISOString()
        }))
      };

      // Write project.json
      const jsonHandle = await this.projectHandle.getFileHandle('project.json', { create: true });
      const jsonWritable = await jsonHandle.createWritable();
      await jsonWritable.write(JSON.stringify(projectData, null, 2));
      await jsonWritable.close();

      // Write audio files
      if (data.audioState) {
        for (const block of data.blocks) {
          const audio = data.audioState[block.id];
          if (audio && audio.blob) {
            try {
              const audioHandle = await this.projectHandle.getFileHandle(`audio_${block.id}.webm`, { create: true });
              const audioWritable = await audioHandle.createWritable();
              await audioWritable.write(audio.blob);
              await audioWritable.close();
            } catch (e) {
              console.warn(`Failed to save audio for block ${block.id}:`, e);
            }
          }
        }
      }

      // Also save to localStorage as metadata cache
      this._cacheToLocalStorage(projectData);

      return { success: true, name: this.projectName };
    } catch (err) {
      if (err.name === 'AbortError') return { success: false, aborted: true };
      throw err;
    }
  }

  /**
   * Open a project from a folder.
   * @returns {Promise<Object|null>} project data
   */
  async openProject() {
    if (!this.hasFileSystemAccess) {
      return this._loadFromLocalStorage();
    }

    try {
      const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      this.projectHandle = dirHandle;
      this.projectName = dirHandle.name;

      // Read project.json
      let projectData;
      try {
        const jsonHandle = await dirHandle.getFileHandle('project.json');
        const file = await jsonHandle.getFile();
        const text = await file.text();
        projectData = JSON.parse(text);
      } catch (e) {
        throw new Error('Pasta inválida: arquivo project.json não encontrado.');
      }

      // Read audio files
      const audioState = {};
      for (const block of projectData.blocks) {
        if (block.audioFilename) {
          try {
            const audioHandle = await dirHandle.getFileHandle(block.audioFilename);
            const audioFile = await audioHandle.getFile();
            const blob = new Blob([await audioFile.arrayBuffer()], { type: 'audio/webm' });
            audioState[block.id] = {
              blob,
              url: URL.createObjectURL(blob)
            };
          } catch (e) {
            console.warn(`Audio not found for block ${block.id}`);
          }
        }
      }

      return { projectData, audioState };
    } catch (err) {
      if (err.name === 'AbortError') return null;
      throw err;
    }
  }

  /** Save a new project to an explicitly chosen folder */
  async saveProjectAs(data, waveformManager) {
    this.projectHandle = null; // force folder picker
    return this.saveProject(data, waveformManager);
  }

  /** Cache metadata to localStorage */
  _cacheToLocalStorage(projectData) {
    try {
      const existing = JSON.parse(localStorage.getItem('oracao_projects') || '[]');
      const idx = existing.findIndex(p => p.name === projectData.name);
      const entry = {
        name: projectData.name,
        savedAt: projectData.savedAt,
        status: projectData.status,
        blockCount: projectData.blocks.length
      };
      if (idx >= 0) existing[idx] = entry;
      else existing.push(entry);
      localStorage.setItem('oracao_projects', JSON.stringify(existing));
    } catch (e) {
      console.warn('localStorage cache failed:', e);
    }
  }

  /** Fallback: save minimal data to localStorage */
  _saveToLocalStorage(data) {
    try {
      const entry = {
        name: data.projectName || 'Projeto sem título',
        savedAt: new Date().toISOString(),
        status: data.status || 'em-andamento',
        blocks: data.blocks,
        trimState: data.trimState || {}
      };
      const existing = JSON.parse(localStorage.getItem('oracao_projects') || '[]');
      const idx = existing.findIndex(p => p.name === entry.name);
      if (idx >= 0) existing[idx] = entry;
      else existing.push(entry);
      localStorage.setItem('oracao_projects', JSON.stringify(existing));
      this.projectName = entry.name;
      return { success: true, name: entry.name, fallback: true };
    } catch (e) {
      throw new Error('Falha ao salvar no armazenamento local.');
    }
  }

  _loadFromLocalStorage() {
    const projects = JSON.parse(localStorage.getItem('oracao_projects') || '[]');
    return projects.length > 0 ? { projectData: projects[projects.length - 1], audioState: {} } : null;
  }

  /** Get list of cached projects from localStorage */
  getCachedProjects() {
    try {
      return JSON.parse(localStorage.getItem('oracao_projects') || '[]');
    } catch {
      return [];
    }
  }

  /** Update project status in cache */
  updateProjectStatus(name, status) {
    try {
      const projects = JSON.parse(localStorage.getItem('oracao_projects') || '[]');
      const idx = projects.findIndex(p => p.name === name);
      if (idx >= 0) {
        projects[idx].status = status;
        localStorage.setItem('oracao_projects', JSON.stringify(projects));
      }
    } catch (e) {
      console.warn('Failed to update status:', e);
    }
  }

  /** Delete project from cache */
  deleteProjectFromCache(name) {
    try {
      const projects = JSON.parse(localStorage.getItem('oracao_projects') || '[]');
      const filtered = projects.filter(p => p.name !== name);
      localStorage.setItem('oracao_projects', JSON.stringify(filtered));
    } catch (e) {
      console.warn('Failed to delete project:', e);
    }
  }
}
