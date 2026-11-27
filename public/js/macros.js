// Apple tvOS Style Macro Controller (Sequencer, Editor & Live Keystroke Recorder)
export class MacroController {
  constructor(app) {
    this.app = app;
    this.macros = [];
    this.currentMacro = null;
    this.isRecording = false;
    this.recordedSteps = [];
    this.lastRecordTimestamp = 0;

    // Hero Card Elements
    this.btnRunHero = document.getElementById('btnRunHeroMacro');
    this.btnPauseHero = document.getElementById('btnPauseHeroMacro');
    this.btnStopHero = document.getElementById('btnStopHeroMacro');
    this.sceneProgressFill = document.getElementById('sceneProgressFill');
    this.sceneStepLabel = document.getElementById('sceneStepLabel');
    this.sceneCountdownLabel = document.getElementById('sceneCountdownLabel');

    // Presets Grid
    this.macrosGrid = document.getElementById('macrosGrid');

    // Live Recorder Elements
    this.btnStartRecording = document.getElementById('btnStartRecording');
    this.recBtnLabel = document.getElementById('recBtnLabel');
    this.recordingStatusBadge = document.getElementById('recordingStatusBadge');
    this.recordedCountLabel = document.getElementById('recordedCountLabel');

    // Editor Elements
    this.editorSelect = document.getElementById('editorMacroSelect');
    this.editorStepsList = document.getElementById('editorStepsList');
    this.btnEditorNew = document.getElementById('btnEditorNewMacro');
    this.btnSaveMacros = document.getElementById('btnSaveMacros');
    this.newStepType = document.getElementById('newStepType');
    this.newStepVal = document.getElementById('newStepVal');
    this.btnAddStep = document.getElementById('btnAddStep');

    this.init();
  }

  async init() {
    await this.loadMacros();
    this.initListeners();
  }

  initListeners() {
    // Hero Scene Controls
    if (this.btnRunHero) {
      this.btnRunHero.addEventListener('click', () => {
        const setupMacro = this.macros.find((m) => m.id.includes('setup') || m.id.includes('wizard')) || this.macros[0];
        if (setupMacro) {
          this.startMacro(setupMacro);
        }
      });
    }

    if (this.btnPauseHero) {
      this.btnPauseHero.addEventListener('click', () => {
        this.togglePause();
      });
    }

    if (this.btnStopHero) {
      this.btnStopHero.addEventListener('click', () => {
        this.stopMacro();
      });
    }

    // Live Keystroke Recorder Toggle
    if (this.btnStartRecording) {
      this.btnStartRecording.addEventListener('click', () => {
        this.toggleRecording();
      });
    }

    // Editor Controls
    if (this.editorSelect) {
      this.editorSelect.addEventListener('change', () => {
        const id = this.editorSelect.value;
        this.currentMacro = this.macros.find((m) => m.id === id) || this.macros[0];
        this.renderEditorSteps();
      });
    }

    if (this.btnEditorNew) {
      this.btnEditorNew.addEventListener('click', () => this.createNewMacro());
    }

    if (this.btnSaveMacros) {
      this.btnSaveMacros.addEventListener('click', () => this.saveMacrosToServer());
    }

    if (this.btnAddStep) {
      this.btnAddStep.addEventListener('click', () => this.addStepFromForm());
    }
  }

  async loadMacros() {
    try {
      const res = await fetch('/api/macros');
      this.macros = await res.json();
      this.renderMacrosGrid();
      this.renderEditorDropdown();

      if (this.macros.length > 0) {
        this.currentMacro = this.macros[0];
        this.renderEditorSteps();
      }
    } catch (err) {
      console.warn('Failed to load macros:', err);
    }
  }

  renderMacrosGrid() {
    if (!this.macrosGrid) return;

    const fragment = document.createDocumentFragment();
    this.macros.forEach((macro) => {
      const tile = document.createElement('div');
      tile.className = 'macro-card-tile';

      const title = document.createElement('div');
      title.className = 'macro-tile-title';
      title.textContent = macro.name;

      const desc = document.createElement('div');
      desc.className = 'macro-tile-desc';
      desc.textContent = macro.description || `${macro.steps.length} steps`;

      tile.append(title, desc);
      tile.addEventListener('click', () => {
        this.startMacro(macro);
      });

      fragment.appendChild(tile);
    });
    this.macrosGrid.replaceChildren(fragment);
  }

  renderEditorDropdown() {
    if (!this.editorSelect) return;

    const fragment = document.createDocumentFragment();
    this.macros.forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.name;
      fragment.appendChild(opt);
    });
    this.editorSelect.replaceChildren(fragment);

    if (this.currentMacro) {
      this.editorSelect.value = this.currentMacro.id;
    }
  }

  renderEditorSteps() {
    if (!this.editorStepsList || !this.currentMacro) return;

    if (!this.currentMacro.steps || this.currentMacro.steps.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-list-placeholder';
      empty.textContent = 'No steps in macro';
      this.editorStepsList.replaceChildren(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    this.currentMacro.steps.forEach((step, idx) => {
      const item = document.createElement('div');
      item.className = 'macro-step-item';

      let desc = '';
      if (step.type === 'key') desc = `Key: ${step.key}`;
      else if (step.type === 'wait') desc = `Wait: ${step.ms}ms`;
      else if (step.type === 'volume') desc = `Volume: ${step.volume}%`;
      else if (step.type === 'mute') desc = `Mute: ${step.mute ? 'On' : 'Off'}`;

      const label = document.createElement('span');
      label.textContent = `#${idx + 1} [${step.type}] ${desc}`;

      const delBtn = document.createElement('button');
      delBtn.className = 'btn-step-delete';
      delBtn.title = 'Remove step';
      delBtn.dataset.stepIndex = String(idx);
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.currentMacro.steps.splice(idx, 1);
        this.renderEditorSteps();
      });

      item.append(label, delBtn);
      fragment.appendChild(item);
    });
    this.editorStepsList.replaceChildren(fragment);
  }

  addStepFromForm() {
    if (!this.currentMacro) return;
    const type = this.newStepType.value;
    const val = this.newStepVal.value.trim();

    if (!val) {
      this.app.showNotification('Please enter a value', 'warn');
      return;
    }

    let stepObj = { type };
    if (type === 'key') {
      stepObj.key = val;
    } else if (type === 'wait') {
      stepObj.ms = parseInt(val, 10) || 500;
    } else if (type === 'volume') {
      stepObj.volume = parseInt(val, 10) || 20;
    } else if (type === 'mute') {
      stepObj.mute = val.toLowerCase() === 'true' || val === '1';
    }

    this.currentMacro.steps.push(stepObj);
    this.newStepVal.value = '';
    this.renderEditorSteps();
  }

  createNewMacro() {
    const name = prompt('New macro name:', 'My New Macro');
    if (!name) return;

    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || `macro-${Date.now()}`;
    const newMacro = {
      id,
      name,
      description: 'Custom macro',
      steps: []
    };

    this.macros.push(newMacro);
    this.currentMacro = newMacro;
    this.renderMacrosGrid();
    this.renderEditorDropdown();
    this.renderEditorSteps();
  }

  async saveMacrosToServer() {
    try {
      const res = await fetch('/api/macros', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.macros)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      this.app.showNotification('Macros saved successfully', 'success');
      this.renderMacrosGrid();
    } catch (err) {
      this.app.showNotification(`Save error: ${err.message}`, 'error');
    }
  }

  // --- Live Keystroke Recorder ---
  toggleRecording() {
    if (this.isRecording) {
      this.stopRecording();
    } else {
      this.startRecording();
    }
  }

  startRecording() {
    this.isRecording = true;
    this.recordedSteps = [];
    this.lastRecordTimestamp = Date.now();

    if (this.btnStartRecording) {
      this.btnStartRecording.classList.add('recording');
    }
    if (this.recBtnLabel) {
      this.recBtnLabel.textContent = 'Stop Recording';
    }
    if (this.recordingStatusBadge) {
      this.recordingStatusBadge.style.display = 'inline-flex';
    }
    if (this.recordedCountLabel) {
      this.recordedCountLabel.textContent = '0 steps';
    }

    this.app.showNotification('Live recording active: Press keys on the remote!', 'info');
  }

  recordKeyStep(key) {
    if (!this.isRecording) return;
    const now = Date.now();
    const elapsed = now - this.lastRecordTimestamp;
    this.lastRecordTimestamp = now;

    // Add wait delay if elapsed > 80ms
    if (elapsed > 80 && this.recordedSteps.length > 0) {
      this.recordedSteps.push({
        type: 'wait',
        ms: Math.min(5000, elapsed),
        description: `Wait ${elapsed}ms`
      });
    }

    this.recordedSteps.push({
      type: 'key',
      key,
      description: `Key ${key}`
    });

    if (this.recordedCountLabel) {
      this.recordedCountLabel.textContent = `${this.recordedSteps.length} steps`;
    }
  }

  stopRecording() {
    this.isRecording = false;

    if (this.btnStartRecording) {
      this.btnStartRecording.classList.remove('recording');
    }
    if (this.recBtnLabel) {
      this.recBtnLabel.textContent = 'Start Recording';
    }
    if (this.recordingStatusBadge) {
      this.recordingStatusBadge.style.display = 'none';
    }

    if (this.recordedSteps.length === 0) {
      this.app.showNotification('Recording stopped: No steps recorded.', 'warn');
      return;
    }

    const name = prompt('Name for recorded macro:', `Recording ${new Date().toLocaleTimeString()}`);
    if (!name) return;

    const id = `rec-${Date.now()}`;
    const newMacro = {
      id,
      name,
      description: `Recorded live on ${new Date().toLocaleDateString()}`,
      steps: this.recordedSteps
    };

    this.macros.push(newMacro);
    this.currentMacro = newMacro;
    this.renderMacrosGrid();
    this.renderEditorDropdown();
    this.renderEditorSteps();
    this.saveMacrosToServer();

    this.app.showNotification(`Macro "${name}" created with ${this.recordedSteps.length} steps!`, 'success');
  }

  // --- Execution & State ---
  async startMacro(macro) {
    const ip = this.app.getCurrentIp();
    if (!ip) {
      this.app.showNotification('No TV IP configured', 'warn');
      return;
    }

    try {
      const res = await fetch('/api/macros/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(macro)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      this.app.showNotification(`Starting macro: ${macro.name}`, 'info');
    } catch (err) {
      this.app.showNotification(`Start error: ${err.message}`, 'error');
    }
  }

  async togglePause() {
    const isPaused = this.btnPauseHero && this.btnPauseHero.textContent === 'Resume';
    const endpoint = isPaused ? '/api/macros/resume' : '/api/macros/pause';

    try {
      await fetch(endpoint, { method: 'POST' });
    } catch (err) {
      this.app.showNotification(`Pause error: ${err.message}`, 'error');
    }
  }

  async stopMacro() {
    try {
      await fetch('/api/macros/stop', { method: 'POST' });
      this.resetHeroUi();
    } catch (err) {
      this.app.showNotification(`Stop error: ${err.message}`, 'error');
    }
  }

  updateState(state) {
    if (!state) return;

    const isActive = state.status === 'running' || state.status === 'paused';
    if (isActive) {
      if (this.btnRunHero) this.btnRunHero.style.display = 'none';
      if (this.btnPauseHero) {
        this.btnPauseHero.style.display = 'inline-block';
        this.btnPauseHero.textContent = state.status === 'paused' ? 'Resume' : 'Pause';
      }
      if (this.btnStopHero) this.btnStopHero.style.display = 'inline-block';

      const stepIdx = typeof state.currentStepIndex === 'number' ? state.currentStepIndex : -1;
      const totalSteps = state.totalSteps || 0;
      const progress = typeof state.progress === 'number'
        ? Math.max(0, Math.min(100, state.progress))
        : (totalSteps > 0 && stepIdx >= 0 ? Math.round(((stepIdx + 1) / totalSteps) * 100) : 0);

      if (this.sceneProgressFill) this.sceneProgressFill.style.width = `${progress}%`;
      if (this.sceneStepLabel) {
        const stepDesc = state.currentStep && state.currentStep.description ? `: ${state.currentStep.description}` : '';
        this.sceneStepLabel.textContent = stepIdx >= 0
          ? `Step ${stepIdx + 1} of ${totalSteps}${stepDesc}`
          : `Starting ${state.currentMacroName || 'Macro'}...`;
      }
    } else {
      this.resetHeroUi();
    }
  }

  updateCountdown(payload) {
    if (this.sceneCountdownLabel && payload) {
      this.sceneCountdownLabel.textContent = `Waiting ${Math.ceil(payload.remainingMs / 1000)}s...`;
    }
  }

  resetHeroUi() {
    if (this.btnRunHero) this.btnRunHero.style.display = 'inline-block';
    if (this.btnPauseHero) this.btnPauseHero.style.display = 'none';
    if (this.btnStopHero) this.btnStopHero.style.display = 'none';
    if (this.sceneProgressFill) this.sceneProgressFill.style.width = '0%';
    if (this.sceneStepLabel) this.sceneStepLabel.textContent = 'Samsung 2019 QLED Wizard';
    if (this.sceneCountdownLabel) this.sceneCountdownLabel.textContent = 'Ready';
  }
}
