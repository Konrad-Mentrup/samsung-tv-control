# Samsung TV Control

A local web application for controlling, diagnosing, and recovering Samsung Tizen TVs over LAN — completely offline with no external CDNs.

| Remote | Macros | Network |
| :---: | :---: | :---: |
| <img src="docs/screenshot-remote.png" alt="Remote control view" width="240" /> | <img src="docs/screenshot-macros.png" alt="Macros and Setup Skipper view" width="240" /> | <img src="docs/screenshot-network.png" alt="Network scanner view" width="240" /> |

## Why This Exists

Some Samsung Tizen TVs suffer from two frustrating firmware bugs: after every power cycle or cold boot, the TV falls back into the initial Setup Wizard, and a frozen Tizen UI/audio stack causes physical remote and volume buttons to stop responding. This tool bypasses the frozen interface over the local network so you can adjust volume via UPnP/SOAP, send WebSocket remote keys, and automate skipping the setup wizard in one click.

## Features

- **Network scanner**: Discovers TVs on your LAN via subnet scan, ARP cache inspection, SSDP/UPnP discovery, and link-local (`169.254.x.x`) direct cable support.
- **Virtual remote control**: Sends remote key commands via WebSocket over port `8002` (with `8001` fallback) and supports keyboard shortcuts.
- **Macro editor & live recorder**: Includes a built-in Setup Wizard Skipper along with a live macro recorder, step delays, and playback controls.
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

## Tested on

| Model | Year | OS |
| --- | --- | --- |
| QE43Q60R | 2019 | Tizen 5.0 |

Reports and contributions for other Samsung TV models are welcome.

## Security

This tool has no built-in authentication. Run it only on your local home network and never expose it directly to the internet.

- **Network binding (`0.0.0.0`)**: The server listens on `0.0.0.0` so you can also open the remote UI from mobile devices on your LAN.
- **LAN probing endpoints (`/api/probe`, `/api/diag/*`)**: These endpoints accept arbitrary target IPs and ports on the local network; anyone already on your LAN could probe those hosts directly (this can be restricted to private IP ranges in the future if needed).
- **Self-signed TV TLS (`rejectUnauthorized: false`)**: The Samsung TV WebSocket client disables TLS certificate verification on port `8002` because Samsung TVs use self-signed certificates.

## Built with AI assistance

This project was created with AI assistance and verified against real hardware.
