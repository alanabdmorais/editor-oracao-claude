# INSTRUCOES_CLAUDE.md

## Editor de Áudio para Orações – Especificações Técnicas

### Contexto

Este documento descreve as funcionalidades a serem adicionadas ao projeto existente **editor-oracao-claude**.

**Repositório base:** https://github.com/alanabdmorais/editor-oracao-claude

O código atual já possui:
- Estrutura modular com ES6 modules
- Fluxo funcional: roteiro → blocos → gravação/upload → corte de silêncios → união de áudios → exportação SRT
- WaveSurfer.js para waveform
- Web Audio API para processamento
- MediaRecorder API para gravação

---

### 1. Navegação por Cabeçalho

**Objetivo:** Substituir os botões "Anterior" e "Próximo" por abas no cabeçalho.

**Implementação:**
- Criar componente de navegação com 5 abas: Roteiro, Blocos, Gravação, Edição, Exportar
- Aba ativa recebe classe CSS `.active` com destaque visual
- Cada aba mostra/esconde a seção correspondente via JavaScript
- Estado dos dados é preservado ao trocar de aba
- Remover os botões de navegação existentes do HTML

**Elementos do cabeçalho:**
- Título "Studio de Oração"
- Abas de navegação
- Nome do projeto atual (exibido)
- Botões: Desfazer, Salvar, Abrir, Biblioteca

---

### 2. Botão Desfazer (Undo) Global

**Objetivo:** Permitir desfazer ações em qualquer seção com atalho Ctrl+Z.

**Implementação:**
- Criar módulo `js/modules/undoManager.js`
- Manter pilha de ações com limite de 20 itens
- Cada ação armazena: tipo, dados anteriores, função de restauração
- Botão de desfazer no cabeçalho
- Atalho Ctrl+Z (Windows) / Cmd+Z (Mac) dispara desfazer
- Botão desabilitado quando pilha vazia

**Ações que devem ser desfazíveis:**
| Seção | Ações |
|-------|-------|
| Roteiro | Edição do texto |
| Blocos | Edição de texto, divisão, união, reordenação, exclusão, adição |
| Gravação | Gravação, importação, substituição de áudio |
| Edição | Corte e salvamento de áudio editado |

---

### 3. Biblioteca de Projetos

**Objetivo:** Gerenciar múltiplos projetos divididos entre "Em Andamento" e "Finalizados".

**Implementação:**
- Criar módulo `js/modules/libraryUI.js`
- Painel lateral ou modal acessado pelo botão "Biblioteca"
- Ler automaticamente a pasta principal de projetos configurada
- Listar projetos com: nome, data da última edição, status
- Ações: Abrir, Renomear, Mover para Finalizados/Reabrir, Duplicar, Excluir

**Armazenamento:**
- Usar IndexedDB ou File System Access API para persistência
- Estrutura de pastas definida na seção 4

---

### 4. Salvamento e Carregamento de Projetos

**Funcionalidades:**
- Salvar Projeto: abre seletor de pasta, salva estrutura completa. Se já salvo, atualiza.
- Abrir Projeto: seleciona pasta, carrega todos os dados, áudios e cortes.
- Biblioteca: detecta projetos na pasta principal.

---

### 5. Gravação – Indicador de Áudio Salvo e Botão Editar

**Objetivo:** Visualizar quando um bloco tem áudio e atalho direto para edição.

**Implementação em recorder.js:**

Para cada bloco, exibir:
- Se áudio existe: ícone "🎵", duração, data da última edição
- Botões: Gravar, Importar, Editar
- Se não há áudio: "❌ Sem áudio", botões Gravar e Importar

**Modal de confirmação para substituição:**
- Quando clicar em Gravar ou Importar e já existir áudio
- Texto: "Já existe áudio neste bloco. Deseja substituir?"
- Opções: "Substituir" e "Cancelar"

---

### 6. Edição de Áudio – Controles Avançados

**Objetivo:** Adicionar cursor animado, Play/Pause, avanço/retrocesso e pré-visualização.

**Implementação em waveformManager.js e novo módulo waveformControls.js:**

**Controles de reprodução:**
- Botão Play: reproduz do início ou posição atual
- Botão Pause: pausa a reprodução
- Botão -5s: retrocede 5 segundos
- Botão +5s: avança 5 segundos

**Cursor animado:**
- Usar evento `wavesurfer.on('audioprocess', ...)` para atualizar posição
- Desenhar marcador visual sobre a waveform

**Interação com waveform:**
- Clique na waveform: pausa e pula para a posição clicada
- Arrastar marcadores de corte: atualiza visualização

**Pré-visualização de corte:**
- Botão separado que reproduz apenas o trecho entre os marcadores

**Salvar corte:**
- Botão "Salvar Corte" substitui o áudio atual pelo trecho cortado
- Modal de confirmação: "Isso vai substituir o áudio atual permanentemente. Confirmar?"

**Marcadores:**
- Dois marcadores arrastáveis na waveform
- Ao reabrir bloco editado, carregar marcadores salvos do projeto.json

---

### 7. Salvamento Individual por Bloco

**Objetivo:** Cada alteração em bloco é persistida imediatamente ou com confirmação.

**Regras:**

- Blocos – Editar texto: salva automaticamente ao sair do campo
- Blocos – Dividir/Unir/Reordenar: salva imediatamente
- Gravação – Gravar/Importar: salva após confirmação
- Edição – Salvar Corte: salva após confirmação

**O que é salvo por bloco:**
- Texto editado
- Caminho do arquivo de áudio
- Duração
- Marcadores de corte (início, fim)
- Timestamp da última edição

---

### 8. Persistência entre Seções

**Objetivo:** Manter dados ao navegar entre abas.

**Regras:**
- Ao trocar de aba, o estado atual é preservado na memória
- Se o projeto foi salvo, dados permanecem no arquivo
- Opcional: perguntar se deseja salvar antes de sair se houver alterações não salvas

---

### 9. Módulos a Criar

| Arquivo | Função |
|---------|--------|
| `js/modules/projectManager.js` | Salvar e carregar projetos (File System Access API) |
| `js/modules/libraryUI.js` | Interface da biblioteca de projetos |
| `js/modules/undoManager.js` | Histórico de ações e desfazer |
| `js/modules/waveformControls.js` | Controles de reprodução e cursor animado |

---

### 10. Modificações em Arquivos Existentes

| Arquivo | Modificações |
|---------|--------------|
| `index.html` | Atualizar cabeçalho com abas e botões; remover botões Anterior/Próximo |
| `css/styles.css` | Estilos para abas ativas, painel de biblioteca, modais |
| `js/main.js` | Integrar novos módulos; controlar navegação por abas |
| `js/modules/blocksManager.js` | Adicionar salvamento individual de texto |
| `js/modules/waveformManager.js` | Adicionar cursor animado e integração com waveformControls |
| `js/modules/recorder.js` | Adicionar indicador de áudio salvo e modal de substituição |

---

### 11. APIs e Dependências

- **File System Access API** – para salvar/carregar projetos em pastas locais
- **WaveSurfer.js** – já utilizado, adicionar eventos para cursor animado
- **Web Audio API** – já utilizada
- **MediaRecorder API** – já utilizada

**Fallback para navegadores sem File System Access:**
- Usar localStorage para metadados e timestamps
- Para áudios: oferecer download/upload manual de arquivos

---

### 12. Resumo das Funcionalidades

1. Navegação por abas no cabeçalho
2. Botão Desfazer global com Ctrl+Z
3. Biblioteca de projetos (andamento e finalizados)
4. Salvamento e carregamento de projetos
5. Indicador de áudio salvo e botão Editar na gravação
6. Modal de confirmação para substituição de áudio
7. Cursor animado na waveform
8. Controles Play, Pause, -5s, +5s na edição
9. Salvamento individual por bloco
10. Persistência entre seções

---

**Importante:** Manter toda a estrutura modular existente. Adicionar os novos módulos e funcionalidades sem quebrar o fluxo atual.

Ao final, forneça os links raw para download de todos os arquivos modificados e criados, mantendo a mesma estrutura de pastas do projeto original.