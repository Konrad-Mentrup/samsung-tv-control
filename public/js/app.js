// Apple tvOS Style Central Application Coordinator
import { VolumeController } from './volume.js';
import { RemoteController } from './remote.js';
import { MacroController } from './macros.js';
import { DiagnosticsController } from './diagnostics.js';

class SamsungApp {
  constructor() {
    this.config = {
      tvIp: '',
      wsPort: 8002,
      hasToken: false,
      upnpPort: 9197
    };

    this.ws = null;
    this.currentTab = 'tab-remote';

    // Header Elements
    this.connectionPill = document.getElementById('connectionPill');
    this.targetIpText = document.getElementById('targetIpText');
    this.dotWs = document.getElementById('dotWs');
    this.dotSoap = document.getElementById('dotSoap');

    // Startup Modal Elements
    this.startupModal = document.getElementById('startupIpModal');
    this.startupIpInput = document.getElementById('startupIpInput');
    this.btnStartupSaveConnect = document.getElementById('btnStartupSaveConnect');
    this.btnStartupRunSkipper = document.getElementById('btnStartupRunSkipper');
    this.btnStartupDismiss = document.getElementById('btnStartupDismiss');

    // Navigation Tabs Elements
    this.navTabBtns = document.querySelectorAll('.nav-tab-btn');
    this.tabPanels = document.querySelectorAll('.app-tab-panel');

    // Settings & Appearance Elements
    this.btnThemeDark = document.getElementById('btnThemeDark');
    this.btnThemeLight = document.getElementById('btnThemeLight');
    this.settingKeyRepeat = document.getElementById('settingKeyRepeat');
    this.settingSwipeSensitivity = document.getElementById('settingSwipeSensitivity');
    this.currentTokenDisplay = document.getElementById('currentTokenDisplay');
    this.btnResetToken = document.getElementById('btnResetToken');

    this.init();
  }

  async init() {
    this.initTheme();
    this.initInAppNavigation();
    this.initStartupModal();
    this.initSettings();

    // Initialize Sub-controllers
    this.volume = new VolumeController(this);
    this.remote = new RemoteController(this);
    this.macros = new MacroController(this);
    this.diagnostics = new DiagnosticsController(this);

    // Load saved configuration from server
    await this.loadConfig();

    // Connect to Backend WebSocket
    this.connectBackendWs();

    // If TV IP is already configured, query volume
    if (this.config.tvIp) {
      setTimeout(() => {
        this.volume.queryVolume();
      }, 500);
    }
  }

  // --- In-App Navigation (5 Tabs) ---
  initInAppNavigation() {
    this.navTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTab = btn.dataset.tab;
        this.switchTab(targetTab);
      });
    });

    // Clicking the top header IP pill jumps straight to the Network tab
    if (this.connectionPill) {
      this.connectionPill.addEventListener('click', () => {
        this.switchTab('tab-network');
      });
    }
  }

  switchTab(targetTabId) {
    this.currentTab = targetTabId;

    this.navTabBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === targetTabId);
    });

    this.tabPanels.forEach((panel) => {
      panel.classList.toggle('active', panel.id === targetTabId);
    });

    // If switching to diagnostics, refresh logs render
    if (targetTabId === 'tab-diagnostics' && this.diagnostics) {
      this.diagnostics.renderLogs();
    }
  }

  // --- Startup No-IP Popup Modal (Scroll-Locked) ---
  initStartupModal() {
    if (this.btnStartupSaveConnect) {
      this.btnStartupSaveConnect.addEventListener('click', () => {
        const ip = this.startupIpInput ? this.startupIpInput.value.trim() : '';
        if (!ip) {
          this.showNotification('Please enter an IP address', 'warn');
          return;
        }
        this.setTargetIp(ip);
        this.closeStartupModal();
      });
    }

    if (this.btnStartupRunSkipper) {
      this.btnStartupRunSkipper.addEventListener('click', async () => {
        const ip = this.startupIpInput ? this.startupIpInput.value.trim() : '';
        if (!ip) {
          this.showNotification('Please enter the TV IP first', 'warn');
          return;
        }

        await this.setTargetIp(ip);
        this.closeStartupModal();

        // Switch to Macros tab and trigger setup wizard macro immediately
        this.switchTab('tab-macros');
        const setupMacro = this.macros.macros.find((m) => m.id.includes('setup') || m.id.includes('wizard')) || this.macros.macros[0];
        if (setupMacro) {
          setTimeout(() => {
            this.macros.startMacro(setupMacro);
          }, 400);
        }
      });
    }

    if (this.btnStartupDismiss) {
      this.btnStartupDismiss.addEventListener('click', () => {
        this.closeStartupModal();
      });
    }
  }

  openStartupModal() {
    if (!this.startupModal) return;
    this.startupModal.classList.add('active');
    document.body.classList.add('modal-scroll-locked');
    if (this.startupIpInput && this.config.tvIp) {
      this.startupIpInput.value = this.config.tvIp;
    }
  }

  closeStartupModal() {
    if (!this.startupModal) return;
    this.startupModal.classList.remove('active');
    document.body.classList.remove('modal-scroll-locked');
  }

  // --- Theme & Appearance (Dark vs Light) ---
  initTheme() {
    const savedTheme = localStorage.getItem('tv-remote-theme') || 'dark';
    this.applyTheme(savedTheme);

    if (this.btnThemeDark) {
      this.btnThemeDark.addEventListener('click', () => this.applyTheme('dark'));
    }
    if (this.btnThemeLight) {
      this.btnThemeLight.addEventListener('click', () => this.applyTheme('light'));
    }
  }

  applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('tv-remote-theme', theme);

    if (this.btnThemeDark) this.btnThemeDark.classList.toggle('active', theme === 'dark');
    if (this.btnThemeLight) this.btnThemeLight.classList.toggle('active', theme === 'light');

    // Update theme-color meta tag
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#070b14' : '#eaf0f8');
    }
  }

  // --- Settings (Key repeat, swipe sensitivity, token) ---
  initSettings() {
    const savedRepeat = localStorage.getItem('tv-repeat-delay') || '180';
    if (this.settingKeyRepeat) {
      this.settingKeyRepeat.value = savedRepeat;
      this.settingKeyRepeat.addEventListener('change', (e) => {
        localStorage.setItem('tv-repeat-delay', e.target.value);
      });
    }

    const savedSwipe = localStorage.getItem('tv-swipe-sensitivity') || '28';
    if (this.settingSwipeSensitivity) {
      this.settingSwipeSensitivity.value = savedSwipe;
      this.settingSwipeSensitivity.addEventListener('change', (e) => {
        localStorage.setItem('tv-swipe-sensitivity', e.target.value);
      });
    }

    if (this.btnResetToken) {
      this.btnResetToken.addEventListener('click', async () => {
        if (!confirm('Delete the saved TV token?')) return;
        try {
          const res = await fetch('/api/config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ wsToken: '' })
          });
          if (!res.ok) throw new Error('Failed to reset token');
          this.config.hasToken = false;
          this.updateTokenDisplay(false);
          this.showNotification('Token reset. Please confirm again on the TV.', 'info');
        } catch (err) {
          this.showNotification(`Error: ${err.message}`, 'error');
        }
      });
    }
  }

  getSettingKeyRepeat() {
    return parseInt(localStorage.getItem('tv-repeat-delay') || '180', 10);
  }

  getSettingSwipeSensitivity() {
    return parseInt(localStorage.getItem('tv-swipe-sensitivity') || '28', 10);
  }

  updateTokenDisplay(hasToken) {
    if (this.currentTokenDisplay) {
      this.currentTokenDisplay.textContent = hasToken ? 'Token set: Yes' : 'Token set: No';
    }
  }

  // --- Configuration & Connection ---
  getCurrentIp() {
    return this.config.tvIp || '';
  }

  async loadConfig() {
    try {
      const res = await fetch('/api/config');
      this.config = await res.json();
      this.updateIpDisplay(this.config.tvIp);
      this.updateTokenDisplay(Boolean(this.config.hasToken));

      // Populate input fields
      const netInput = document.getElementById('networkIpInput');
      if (netInput && this.config.tvIp) netInput.value = this.config.tvIp;

      // If no IP is saved, trigger startup popup modal!
      if (!this.config.tvIp || this.config.tvIp.trim() === '') {
        this.openStartupModal();
      }
    } catch (err) {
      console.warn('Config load failed:', err);
      this.openStartupModal();
    }
  }

  updateIpDisplay(ip) {
    if (this.targetIpText) {
      this.targetIpText.textContent = ip || 'Connect TV';
    }
  }

  async setTargetIp(ip) {
    const cleanIp = String(ip).replace(/^https?:\/\//, '').replace(/\/.*$/, '').trim();
    if (!cleanIp) return;

    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tvIp: cleanIp })
      });
      const data = await res.json();
      if (res.ok) {
        this.config = data.config || { ...this.config, tvIp: cleanIp };
        this.updateIpDisplay(cleanIp);
        this.updateTokenDisplay(Boolean(this.config.hasToken));
        this.showNotification(`TV connected: ${cleanIp}`, 'success');

        // Connect remote WS
        this.connectTvRemote(cleanIp);

        // Query volume
        if (this.volume) {
          this.volume.queryVolume();
        }
      }
    } catch (err) {
      this.showNotification(`Error: ${err.message}`, 'error');
    }
  }

  async connectTvRemote(ip) {
    this.updateWsStatus('connecting');
    try {
      const res = await fetch('/api/remote/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip })
      });
      const data = await res.json();
      if (data.status) {
        this.updateWsStatus(data.status.status);
      }
    } catch {
      this.updateWsStatus('disconnected');
    }
  }

  updateWsStatus(status) {
    if (!this.dotWs) return;
    this.dotWs.className = 'badge-dot';

    if (status === 'connected') {
      this.dotWs.classList.add('connected');
    } else if (status === 'authorizing' || status === 'connecting') {
      this.dotWs.classList.add('connecting');
      if (status === 'authorizing') {
        this.showNotification('Please press "Allow" on the TV', 'info');
      }
    } else {
      this.dotWs.classList.add('disconnected');
    }
  }

  updateSoapStatus(status) {
    if (!this.dotSoap) return;
    this.dotSoap.className = 'badge-dot';

    if (status === 'connected') {
      this.dotSoap.classList.add('connected');
    } else if (status === 'checking') {
      this.dotSoap.classList.add('checking');
    } else {
      this.dotSoap.classList.add('disconnected');
    }
  }

  // --- Backend WebSocket ---
  connectBackendWs() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${location.host}/ws`;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onmessage = (event) => {
        try {
          const { type, payload } = JSON.parse(event.data);
          this.handleBackendEvent(type, payload);
        } catch {}
      };

      this.ws.onclose = () => {
        setTimeout(() => this.connectBackendWs(), 2500);
      };
    } catch {}
  }

  handleBackendEvent(type, payload) {
    switch (type) {
      case 'init':
        if (payload.recentLogs && this.diagnostics) {
          payload.recentLogs.forEach((l) => this.diagnostics.addLog(l));
        }
        if (payload.remoteStatus) {
          this.updateWsStatus(payload.remoteStatus.status);
        }
        if (payload.macroStatus && this.macros) {
          this.macros.updateState(payload.macroStatus);
        }
        break;

      case 'log':
        if (this.diagnostics) {
          this.diagnostics.addLog(payload);
        }
        break;

      case 'remote-status':
        this.updateWsStatus(payload.status);
        break;

      case 'remote-token':
        this.config.hasToken = Boolean(payload?.hasToken ?? payload?.token);
        this.updateTokenDisplay(this.config.hasToken);
        if (this.config.hasToken) {
          this.showNotification('TV pairing token saved', 'success');
        }
        break;

      case 'macro-state':
        if (this.macros) {
          this.macros.updateState(payload);
        }
        break;

      case 'macro-countdown':
        if (this.macros) {
          this.macros.updateCountdown(payload);
        }
        break;

      case 'macro-complete':
        this.showNotification(`Macro completed: ${payload.name}`, 'success');
        break;

      default:
        break;
    }
  }

  showNotification(message, type = 'info') {
    const container = document.getElementById('apple-notification-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'apple-toast';
    toast.textContent = message;

    if (type === 'error') toast.style.borderColor = 'rgba(255, 69, 58, 0.4)';
    if (type === 'success') toast.style.borderColor = 'rgba(48, 209, 88, 0.4)';
    if (type === 'warn') toast.style.borderColor = 'rgba(255, 159, 10, 0.4)';

    container.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('visible');
    });

    setTimeout(() => {
      toast.classList.remove('visible');
      setTimeout(() => toast.remove(), 260);
    }, 3200);
  }
}

// Start application
window.addEventListener('DOMContentLoaded', () => {
  window.app = new SamsungApp();
});
