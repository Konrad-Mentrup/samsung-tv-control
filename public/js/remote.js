// Apple tvOS Style Remote & Touchpad Controller
export class RemoteController {
  constructor(app) {
    this.app = app;
    this.activeRepeatTimer = null;
    this.repeatInterval = null;

    this.touchStartX = 0;
    this.touchStartY = 0;
    this.touchStartTime = 0;

    this.keyMap = {
      'ArrowUp': 'KEY_UP',
      'ArrowDown': 'KEY_DOWN',
      'ArrowLeft': 'KEY_LEFT',
      'ArrowRight': 'KEY_RIGHT',
      'Enter': 'KEY_ENTER',
      'Escape': 'KEY_RETURN',
      'Backspace': 'KEY_RETURN',
      'h': 'KEY_HOME',
      'H': 'KEY_HOME',
      's': 'KEY_SOURCE',
      'S': 'KEY_SOURCE',
      'p': 'KEY_POWER',
      'P': 'KEY_POWER',
      'r': 'KEY_RED',
      'g': 'KEY_GREEN',
      'y': 'KEY_YELLOW',
      'b': 'KEY_CYAN'
    };

    this.initClickHandlers();
    this.initTouchpadGestures();
    this.initKeyboardHandlers();
    this.initCollapsibleNumpad();
  }

  initClickHandlers() {
    // Normal buttons and hold-to-repeat buttons
    document.querySelectorAll('[data-key]').forEach((btn) => {
      const key = btn.dataset.key;
      const shouldRepeat = btn.dataset.repeat === 'true';

      if (shouldRepeat) {
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          this.startKeyRepeat(key, btn);
        });

        const stopRepeat = () => this.stopKeyRepeat(btn);
        btn.addEventListener('pointerup', stopRepeat);
        btn.addEventListener('pointercancel', stopRepeat);
        btn.addEventListener('pointerleave', stopRepeat);
      } else {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          this.sendKey(key);
        });
      }
    });
  }

  startKeyRepeat(key, element) {
    this.stopKeyRepeat();
    this.sendKey(key);
    if (element) element.classList.add('active');

    const repeatDelay = this.app.getSettingKeyRepeat ? this.app.getSettingKeyRepeat() : 180;

    // After 350ms initial hold, fire at configured interval
    this.activeRepeatTimer = setTimeout(() => {
      this.repeatInterval = setInterval(() => {
        this.sendKey(key);
      }, repeatDelay);
    }, 350);
  }

  stopKeyRepeat(element) {
    if (this.activeRepeatTimer) clearTimeout(this.activeRepeatTimer);
    if (this.repeatInterval) clearInterval(this.repeatInterval);
    this.activeRepeatTimer = null;
    this.repeatInterval = null;
    if (element) element.classList.remove('active');
  }

  initTouchpadGestures() {
    const pad = document.getElementById('touchClickpad');
    const centerBtn = document.getElementById('clickpadCenter');
    if (!pad) return;

    let isSwiping = false;

    pad.addEventListener('pointerdown', (e) => {
      // If clicking center button, let its native handler handle it
      if (e.target === centerBtn || (centerBtn && centerBtn.contains(e.target))) {
        return;
      }
      this.touchStartX = e.clientX;
      this.touchStartY = e.clientY;
      this.touchStartTime = Date.now();
      isSwiping = true;
    });

    pad.addEventListener('pointerup', (e) => {
      if (!isSwiping) return;
      isSwiping = false;

      const deltaX = e.clientX - this.touchStartX;
      const deltaY = e.clientY - this.touchStartY;
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);
      const elapsed = Date.now() - this.touchStartTime;

      const threshold = this.app.getSettingSwipeSensitivity ? this.app.getSettingSwipeSensitivity() : 28;

      if (absX > threshold || absY > threshold) {
        // Swipe gesture recognized
        if (absX > absY) {
          if (deltaX > 0) {
            this.triggerDirection('right');
          } else {
            this.triggerDirection('left');
          }
        } else {
          if (deltaY > 0) {
            this.triggerDirection('down');
          } else {
            this.triggerDirection('up');
          }
        }
      } else if (elapsed < 300) {
        // Quick tap on touchpad surface outside center button -> triggers Enter
        this.sendKey('KEY_ENTER');
        if (centerBtn) {
          centerBtn.classList.add('active');
          setTimeout(() => centerBtn.classList.remove('active'), 180);
        }
      }
    });

    pad.addEventListener('pointercancel', () => {
      isSwiping = false;
    });
  }

  triggerDirection(dir) {
    const key = `KEY_${dir.toUpperCase()}`;
    this.sendKey(key);

    const arrowEl = document.querySelector(`.clickpad-arrow.${dir}`);
    if (arrowEl) {
      arrowEl.classList.add('active');
      setTimeout(() => arrowEl.classList.remove('active'), 200);
    }
  }

  initKeyboardHandlers() {
    window.addEventListener('keydown', (e) => {
      const tag = e.target.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        return;
      }

      // Volume Bypass shortcuts (+ / - / m)
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        this.app.volume.setAbsoluteVolume(Math.min(100, this.app.volume.currentVolume + 2));
        return;
      }
      if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        this.app.volume.setAbsoluteVolume(Math.max(0, this.app.volume.currentVolume - 2));
        return;
      }
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        this.app.volume.toggleMute();
        return;
      }

      // Navigation mapping
      const mappedKey = this.keyMap[e.key];
      if (mappedKey) {
        e.preventDefault();
        this.sendKey(mappedKey);

        const btn = document.querySelector(`[data-key="${mappedKey}"]`);
        if (btn) {
          btn.classList.add('active');
          setTimeout(() => btn.classList.remove('active'), 160);
        }
      }
    });
  }

  initCollapsibleNumpad() {
    const trigger = document.getElementById('btnToggleNumpad');
    const content = document.getElementById('numpadCollapsible');
    const chevron = document.getElementById('numpadChevron');

    if (trigger && content) {
      trigger.addEventListener('click', () => {
        const isOpen = content.classList.toggle('open');
        if (chevron) {
          chevron.style.transform = isOpen ? 'rotate(180deg)' : 'rotate(0deg)';
        }
      });
    }
  }

  async sendKey(key, cmd = 'Click') {
    const ip = this.app.getCurrentIp();
    if (!ip) {
      this.app.showNotification('No TV IP configured', 'warn');
      return;
    }

    // Pass key to Macro recorder if recording is active
    if (this.app.macros && this.app.macros.isRecording) {
      this.app.macros.recordKeyStep(key);
    }

    try {
      const res = await fetch('/api/remote/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, cmd })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Send failed');
      }
      this.app.updateWsStatus('connected');
    } catch (err) {
      this.app.showNotification(`Key [${key}] failed: ${err.message}`, 'error');
    }
  }
}
