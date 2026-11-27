// Apple tvOS Style Diagnostics, Scanner & Logs Controller
export class DiagnosticsController {
  constructor(app) {
    this.app = app;
    this.logs = [];
    this.logFilter = 'ALL';

    // Network Tab Elements
    this.networkIpInput = document.getElementById('networkIpInput');
    this.btnSaveNetworkIp = document.getElementById('btnSaveNetworkIp');
    this.btnStartScan = document.getElementById('btnStartScan');
    this.scanBtnLabel = document.getElementById('scanBtnLabel');
    this.sonarRadar = document.getElementById('sonarRadarContainer');
    this.discoveredDevicesList = document.getElementById('discoveredDevicesList');
    this.networkInterfacesBox = document.getElementById('networkInterfacesBox');

    // Startup Modal Scan Elements
    this.btnStartupScan = document.getElementById('btnStartupScan');
    this.startupScanResults = document.getElementById('startupScanResults');
    this.startupScanList = document.getElementById('startupScanList');

    // Diagnostics Tab Elements
    this.btnInspectPorts = document.getElementById('btnInspectPorts');
    this.btnFetchDeviceInfo = document.getElementById('btnFetchDeviceInfo');
    this.deviceInfoBox = document.getElementById('deviceInfoBox');

    // Live Logs Elements
    this.logTerminal = document.getElementById('liveLogTerminal');
    this.logFilterSelect = document.getElementById('logCategoryFilter');
    this.btnCopyLogs = document.getElementById('btnCopyLogs');
    this.btnClearLogs = document.getElementById('btnClearLogs');

    this.init();
  }

  init() {
    this.initListeners();
    this.loadInterfaces();
  }

  initListeners() {
    // Save IP in Network Tab
    if (this.btnSaveNetworkIp && this.networkIpInput) {
      this.btnSaveNetworkIp.addEventListener('click', () => {
        const ip = this.networkIpInput.value.trim();
        if (ip) {
          this.app.setTargetIp(ip);
        }
      });
    }

    // Start Scan (from Network tab or Startup modal)
    if (this.btnStartScan) {
      this.btnStartScan.addEventListener('click', () => {
        this.startNetworkScan();
      });
    }

    if (this.btnStartupScan) {
      this.btnStartupScan.addEventListener('click', () => {
        this.startNetworkScan(true);
      });
    }

    // Port Inspector
    if (this.btnInspectPorts) {
      this.btnInspectPorts.addEventListener('click', () => {
        this.inspectPorts();
      });
    }

    // Device Info & UPnP
    if (this.btnFetchDeviceInfo) {
      this.btnFetchDeviceInfo.addEventListener('click', () => {
        this.fetchDeviceInfo();
      });
    }

    // Logs Controls
    if (this.logFilterSelect) {
      this.logFilterSelect.addEventListener('change', (e) => {
        this.logFilter = e.target.value;
        this.renderLogs();
      });
    }

    if (this.btnClearLogs) {
      this.btnClearLogs.addEventListener('click', async () => {
        try {
          await fetch('/api/logs/clear', { method: 'POST' });
          this.logs = [];
          this.renderLogs();
          this.app.showNotification('Logs cleared', 'info');
        } catch {}
      });
    }

    if (this.btnCopyLogs) {
      this.btnCopyLogs.addEventListener('click', () => {
        const text = this.logs.map((l) => `[${l.timeFormatted || ''}] [${l.category}] ${l.message}`).join('\n');
        navigator.clipboard.writeText(text);
        this.app.showNotification('Logs copied to clipboard', 'info');
      });
    }
  }

  async loadInterfaces() {
    try {
      const [ifRes, arpRes] = await Promise.all([
        fetch('/api/interfaces'),
        fetch('/api/arp')
      ]);
      const ifaces = await ifRes.json();
      const arps = await arpRes.json();

      if (this.networkInterfacesBox) {
        const fragment = document.createDocumentFragment();
        ifaces.forEach((iface) => {
          const row = document.createElement('div');
          const label = document.createElement('strong');
          label.textContent = `${iface.name}: `;
          row.appendChild(label);
          row.appendChild(document.createTextNode(`${iface.address} / ${iface.netmask}`));
          fragment.appendChild(row);
        });
        if (arps.length > 0) {
          const header = document.createElement('div');
          header.style.marginTop = '8px';
          header.style.borderTop = '1px solid var(--border-hairline)';
          header.style.paddingTop = '6px';
          const strong = document.createElement('strong');
          strong.textContent = `ARP Cache (${arps.length}):`;
          header.appendChild(strong);
          fragment.appendChild(header);

          arps.slice(0, 8).forEach((entry) => {
            const row = document.createElement('div');
            row.textContent = `${entry.ip} • ${entry.mac}`;
            fragment.appendChild(row);
          });
        }
        this.networkInterfacesBox.replaceChildren(fragment);
      }
    } catch (err) {
      if (this.networkInterfacesBox) {
        this.networkInterfacesBox.textContent = `Load error: ${err.message}`;
      }
    }
  }

  async startNetworkScan(isFromStartupModal = false) {
    if (this.scanBtnLabel) this.scanBtnLabel.textContent = 'Scanning...';
    if (this.sonarRadar) this.sonarRadar.style.display = 'flex';

    if (isFromStartupModal && this.startupScanResults) {
      this.startupScanResults.style.display = 'block';
      if (this.startupScanList) {
        this.startupScanList.replaceChildren(this.createEmptyPlaceholder('Scanning...'));
      }
    }

    try {
      const res = await fetch('/api/scan');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Scan failed');
      const devices = data.devices || [];

      this.renderDiscoveredDevices(devices);

      if (isFromStartupModal && this.startupScanList) {
        this.renderStartupModalDevices(devices);
      }

      this.app.showNotification(`Scan complete: ${devices.length} Samsung device(s) found`, 'success');
    } catch (err) {
      this.app.showNotification(`Scan failed: ${err.message}`, 'error');
    } finally {
      if (this.scanBtnLabel) this.scanBtnLabel.textContent = 'Start Scan';
      if (this.sonarRadar) this.sonarRadar.style.display = 'none';
    }
  }

  createEmptyPlaceholder(text) {
    const el = document.createElement('div');
    el.className = 'empty-list-placeholder';
    el.textContent = text;
    return el;
  }

  createDeviceCard(dev, { subtitle, compact = false, onSelect }) {
    const card = document.createElement('div');
    card.className = 'discovered-item-card';
    if (compact) card.style.padding = '6px 10px';

    const info = document.createElement('div');
    info.className = 'discovered-item-info';

    const ipSpan = document.createElement('span');
    ipSpan.className = 'discovered-ip';
    if (compact) ipSpan.style.fontSize = '0.8rem';
    ipSpan.textContent = dev.ip;

    const hostSpan = document.createElement('span');
    hostSpan.className = 'discovered-host';
    hostSpan.textContent = subtitle;

    info.append(ipSpan, hostSpan);

    const btn = document.createElement('button');
    btn.className = 'btn-capsule';
    btn.style.color = 'var(--accent)';
    if (compact) btn.style.padding = '4px 8px';
    btn.textContent = 'Select';
    btn.addEventListener('click', onSelect);

    card.append(info, btn);
    return card;
  }

  renderDiscoveredDevices(devices) {
    if (!this.discoveredDevicesList) return;

    if (devices.length === 0) {
      this.discoveredDevicesList.replaceChildren(
        this.createEmptyPlaceholder('No responding Samsung TVs found in subnet')
      );
      return;
    }

    const fragment = document.createDocumentFragment();
    devices.forEach((dev) => {
      const openPorts = dev.ports && typeof dev.ports === 'object'
        ? Object.entries(dev.ports).filter(([, isOpen]) => Boolean(isOpen)).map(([port]) => port)
        : [];
      const subtitle = `${dev.name || 'Samsung Smart TV'}${openPorts.length > 0 ? ` (Ports: ${openPorts.join(', ')})` : ''}`;

      fragment.appendChild(this.createDeviceCard(dev, {
        subtitle,
        onSelect: () => {
          this.app.setTargetIp(dev.ip);
          if (this.networkIpInput) this.networkIpInput.value = dev.ip;
        }
      }));
    });
    this.discoveredDevicesList.replaceChildren(fragment);
  }

  renderStartupModalDevices(devices) {
    if (!this.startupScanList) return;

    if (devices.length === 0) {
      this.startupScanList.replaceChildren(
        this.createEmptyPlaceholder('No TV found. Please enter IP manually.')
      );
      return;
    }

    const fragment = document.createDocumentFragment();
    devices.forEach((dev) => {
      fragment.appendChild(this.createDeviceCard(dev, {
        subtitle: dev.name || 'Samsung TV',
        compact: true,
        onSelect: () => {
          const startupInput = document.getElementById('startupIpInput');
          if (startupInput) startupInput.value = dev.ip;
          this.app.setTargetIp(dev.ip);
          this.app.closeStartupModal();
        }
      }));
    });
    this.startupScanList.replaceChildren(fragment);
  }

  async inspectPorts() {
    const ip = this.app.getCurrentIp();
    if (!ip) {
      this.app.showNotification('No TV IP configured', 'warn');
      return;
    }

    document.querySelectorAll('.port-badge').forEach((b) => {
      b.className = 'port-badge checking';
      b.textContent = 'Checking...';
    });

    try {
      const res = await fetch('/api/diag/inspect-ports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Port check failed');
      const portsMap = data.ports || {};

      Object.entries(portsMap).forEach(([port, isOpen]) => {
        const tile = document.querySelector(`.port-tile[data-port="${port}"]`);
        if (tile) {
          const badge = tile.querySelector('.port-badge');
          if (badge) {
            badge.className = `port-badge ${isOpen ? 'open' : 'closed'}`;
            badge.textContent = isOpen ? 'Open' : 'Closed';
          }
        }
      });

      this.app.showNotification('Port check complete', 'info');
    } catch (err) {
      this.app.showNotification(`Port inspector error: ${err.message}`, 'error');
    }
  }

  async fetchDeviceInfo() {
    const ip = this.app.getCurrentIp();
    if (!ip) {
      this.app.showNotification('No TV IP configured', 'warn');
      return;
    }

    if (this.deviceInfoBox) {
      this.deviceInfoBox.textContent = 'Querying TV REST & UPnP...';
    }

    try {
      const [restRes, upnpRes] = await Promise.all([
        fetch(`/api/diag/device-info?ip=${encodeURIComponent(ip)}`),
        fetch(`/api/diag/upnp-desc?ip=${encodeURIComponent(ip)}`)
      ]);

      const restData = await restRes.json();
      const upnpData = await upnpRes.json();

      let output = `=== REST /api/v2/ Info ===\n`;
      output += JSON.stringify(restData, null, 2);
      output += `\n\n=== UPnP XML Status ===\n`;
      output += upnpData.reachable
        ? `Reachable (${upnpData.url || 'UPnP'})!\n${upnpData.xml ? upnpData.xml.substring(0, 300) : ''}...`
        : `Unreachable: ${upnpData.error || 'Port 9197 not responding'}`;

      if (this.deviceInfoBox) {
        this.deviceInfoBox.textContent = output;
      }
    } catch (err) {
      if (this.deviceInfoBox) {
        this.deviceInfoBox.textContent = `Error: ${err.message}`;
      }
    }
  }

  addLog(entry) {
    if (!entry) return;
    this.logs.unshift(entry);
    if (this.logs.length > 300) {
      this.logs.pop();
    }
    this.renderLogs();
  }

  renderLogs() {
    if (!this.logTerminal) return;

    const filtered = this.logs.filter((l) => {
      if (this.logFilter === 'ALL') return true;
      return l.category === this.logFilter;
    });

    const fragment = document.createDocumentFragment();
    filtered.slice(0, 80).forEach((l) => {
      const row = document.createElement('div');
      const catClass = (l.category || '').toLowerCase();
      row.className = `log-entry ${catClass} ${l.level || ''}`;
      row.textContent = `[${l.timeFormatted || new Date().toLocaleTimeString()}] [${l.category || 'LOG'}] ${l.message}`;
      fragment.appendChild(row);
    });
    this.logTerminal.replaceChildren(fragment);
  }
}
