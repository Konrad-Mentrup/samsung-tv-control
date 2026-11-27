# Samsung TV Control

A local web application for controlling, diagnosing, and recovering Samsung Tizen TVs over LAN — completely offline with no external CDNs.

| Remote | Macros | Network |
| :---: | :---: | :---: |
| <img src="docs/screenshot-remote.png" alt="Remote control view" width="240" /> | <img src="docs/screenshot-macros.png" alt="Macros and Setup Skipper view" width="240" /> | <img src="docs/screenshot-network.png" alt="Network scanner view" width="240" /> |

## Why this exists

My Samsung QE43Q60R (2019, Tizen 5.0) started booting into the initial Setup Wizard after every power cycle, and the physical remote and volume keys stopped responding. This tool talks to the TV over the network instead: it sends remote keys via WebSocket, sets the volume via UPnP/SOAP, and replays a macro that clicks through the Setup Wizard for you.

If your TV shows similar symptoms it might help you too, but I could only test it on this one model (see [Tested on](#tested-on)).

## Features

- **Network scanner**: Discovers TVs on your LAN via subnet scan, ARP cache inspection, SSDP/UPnP discovery, and link-local (`169.254.x.x`) direct cable support.
- **Virtual remote control**: Sends remote key commands via WebSocket over port `8002` (with `8001` fallback) and supports keyboard shortcuts.
- **Macro editor & live recorder**: Built-in Setup Wizard Skipper (recorded on the QE43Q60R; wizard steps differ between models and firmware versions, so you may need to adjust the macro), along with a live macro recorder, step delays, and playback controls.
- **Volume control via UPnP/SOAP**: Uses a `RenderingControl:1` bypass on port `9197` / `7676` to get/set volume and mute state even when the TV's UI or audio stack is frozen.

## Setup

### Step 1: Install dependencies

Install Node.js (`>= 18`) and install the project dependencies:

```bash
npm install
```

### Step 2: Configure your TV

Copy `config.example.json` to `config.json` and set `tvIp` to your TV's IP address:

```bash
cp config.example.json config.json
```

### Step 3: Start the app

Start the server and open `http://localhost:3000` in your browser:

```bash
npm start
```

### First connection

The first time you connect, the TV shows an "Allow" prompt. Accept it with the TV remote. The pairing token is then saved to `config.json` (git-ignored, never commit it). The TV must be powered on and on the same network. To use the UI from your phone, open `http://<computer-ip>:3000`. The Network tab can scan for your TV's IP address.

## Tested on

| Model | Year | OS |
| --- | --- | --- |
| QE43Q60R | 2019 | Tizen 5.0 |

Reports and contributions for other Samsung TV models are welcome. Open an issue with your model, year and what worked.

## Security

This tool has no built-in authentication. Run it only on your local home network and never expose it directly to the internet.

- **Network binding (`0.0.0.0`)**: The server listens on `0.0.0.0` so you can also open the remote UI from mobile devices on your LAN.
- **LAN probing endpoints (`/api/probe`, `/api/diag/*`)**: These endpoints accept arbitrary target IPs and ports on the local network; anyone already on your LAN could probe those hosts directly (this can be restricted to private IP ranges in the future if needed).
- **Self-signed TV TLS (`rejectUnauthorized: false`)**: The Samsung TV WebSocket client disables TLS certificate verification on port `8002` because Samsung TVs use self-signed certificates.

## Built with AI assistance

This project was created with AI assistance and verified against real hardware.

## License

MIT, see [LICENSE](LICENSE).

## Disclaimer

Not affiliated with, endorsed by, or sponsored by Samsung. Samsung and Tizen are trademarks of their respective owners.
