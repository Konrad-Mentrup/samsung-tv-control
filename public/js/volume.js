// Apple tvOS Style Volume Bypass Controller (SOAP RenderingControl)
export class VolumeController {
  constructor(app) {
    this.app = app;
    this.currentVolume = 20;
    this.isMuted = false;
    this.repeatTimer = null;
    this.repeatInterval = null;

    this.slider = document.getElementById('volumeSlider');
    this.display = document.getElementById('volumeValueDisplay');
    this.muteBtn = document.getElementById('btnToggleMute');
    this.muteLabel = document.getElementById('muteBtnLabel');
    this.btnStepDown = document.getElementById('btnVolStepDown');
    this.btnStepUp = document.getElementById('btnVolStepUp');
    this.btnRockerUp = document.getElementById('btnRockerVolUp');
    this.btnRockerDown = document.getElementById('btnRockerVolDown');

    this.initListeners();
  }

  initListeners() {
    // Slider Drag & Release
    if (this.slider) {
      this.slider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (this.display) this.display.textContent = `${val}%`;
        this.currentVolume = val;
      });

      this.slider.addEventListener('change', (e) => {
        const val = parseInt(e.target.value, 10);
        this.setAbsoluteVolume(val);
      });
    }

    // Step Buttons (both card buttons and vertical rocker buttons)
    const stepButtons = [
      { el: this.btnStepDown, step: -2 },
      { el: this.btnStepUp, step: 2 },
      { el: this.btnRockerDown, step: -2 },
      { el: this.btnRockerUp, step: 2 }
    ];

    stepButtons.forEach(({ el, step }) => {
      if (!el) return;

      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.startVolumeRepeat(step);
      });

      const stop = () => this.stopVolumeRepeat();
      el.addEventListener('pointerup', stop);
      el.addEventListener('pointercancel', stop);
      el.addEventListener('pointerleave', stop);
    });

    // Preset Capsules (0%, 15%, 30%, 50%, 75%)
    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = parseInt(btn.dataset.preset, 10);
        this.setAbsoluteVolume(val);
      });
    });

    // Mute Toggle
    if (this.muteBtn) {
      this.muteBtn.addEventListener('click', () => {
        this.toggleMute();
      });
    }
  }

  startVolumeRepeat(delta) {
    this.stopVolumeRepeat();
    const newVol = Math.max(0, Math.min(100, this.currentVolume + delta));
    this.setAbsoluteVolume(newVol);

    const repeatDelay = this.app.getSettingKeyRepeat ? this.app.getSettingKeyRepeat() : 180;

    this.repeatTimer = setTimeout(() => {
      this.repeatInterval = setInterval(() => {
        const nextVol = Math.max(0, Math.min(100, this.currentVolume + delta));
        this.setAbsoluteVolume(nextVol);
      }, repeatDelay);
    }, 380);
  }

  stopVolumeRepeat() {
    if (this.repeatTimer) clearTimeout(this.repeatTimer);
    if (this.repeatInterval) clearInterval(this.repeatInterval);
    this.repeatTimer = null;
    this.repeatInterval = null;
  }

  updateUi(val, muted = null) {
    this.currentVolume = val;
    if (this.slider) this.slider.value = val;
    if (this.display) this.display.textContent = `${val}%`;

    if (muted !== null) {
      this.isMuted = muted;
      if (this.muteLabel) this.muteLabel.textContent = muted ? 'Muted' : 'Mute';
      if (this.muteBtn) {
        this.muteBtn.classList.toggle('active', muted);
      }
    }
  }

  async setAbsoluteVolume(vol) {
    const ip = this.app.getCurrentIp();
    if (!ip) {
      this.app.showNotification('No TV IP configured', 'warn');
      return;
    }

    this.updateUi(vol);

    try {
      const res = await fetch('/api/volume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip, volume: vol })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'SetVolume failed');
      }
      this.updateUi(data.volume);
      this.app.updateSoapStatus('connected');
    } catch (err) {
      this.app.updateSoapStatus('disconnected');
      this.app.showNotification(`Volume error: ${err.message}`, 'error');
    }
  }

  async toggleMute() {
    const ip = this.app.getCurrentIp();
    if (!ip) return;

    const newMute = !this.isMuted;
    try {
      const res = await fetch('/api/mute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip, mute: newMute })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      this.updateUi(this.currentVolume, data.mute);
      this.app.updateSoapStatus('connected');
    } catch (err) {
      this.app.updateSoapStatus('disconnected');
      this.app.showNotification(`Mute failed: ${err.message}`, 'error');
    }
  }

  async queryVolume() {
    const ip = this.app.getCurrentIp();
    if (!ip) return;

    this.app.updateSoapStatus('checking');

    try {
      const res = await fetch(`/api/volume?ip=${encodeURIComponent(ip)}`);
      const data = await res.json();
      if (res.ok && typeof data.volume === 'number') {
        this.updateUi(data.volume);
        this.app.updateSoapStatus('connected');
      } else {
        this.app.updateSoapStatus('disconnected');
      }

      // Also query mute status
      const muteRes = await fetch(`/api/mute?ip=${encodeURIComponent(ip)}`);
      const muteData = await muteRes.json();
      if (muteRes.ok && typeof muteData.mute === 'boolean') {
        this.updateUi(this.currentVolume, muteData.mute);
      }
    } catch {
      this.app.updateSoapStatus('disconnected');
    }
  }
}
