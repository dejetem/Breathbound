# Breathbound: Stillwater

**A bio-reactive nocturnal lantern sanctuary built with Electron and the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/docs).**

Guide a glowing paper lantern across a moonlit lake using your real-time **breathing waveform**, **cardiac pulse & pleth trace**, **HRV**, **blinks**, and **facial expressions** - 100% hands-free, with zero stress, no game-over, and privacy-first camera consent.

---

## How Live Human Signals Shape the Sanctuary

| SmartSpectra Signal | SDK Metric(s) | Real-Time Effect in Breathbound |
|---|---|---|
| **Breathing Waveform & Rate** | `CHEST_BREATHING`, `ABDOMEN_BREATHING`, `BREATHING_RATE` | **Inhale** lifts your lantern through upper **Breath-Arc Spirit Gates** (illuminating stars in the sky constellation) and gathers fireflies; **exhale** glides down through lower gates and awakens dormant lotus blossoms with a color-shifting breath ribbon. |
| **Pulse & Arterial Pressure Trace** | `PULSE_RATE`, `ARTERIAL_PRESSURE_TRACE` | Drives the live heartbeat glow pulsing inside your lantern core and ripples softly in the water reflection. |
| **Heart Rate Variability (HRV)** | `HRV` (`rmssd`, `sdnn`, `baevsky`) | Builds **Calm Coherence**, brightening the aurora sky, revealing luminous koi fish beneath the lake, and unlocking richer harmonics in the WebAudio generative soundtrack. |
| **Facial Expressions (Smile)** | `EXPRESSIONS` (`ExpressionType.HAPPY`) | Radiates a golden **Sun-Bloom Aura** that blooms nearby lotuses at once and draws fireflies into orbit. |
| **Blink Detection** | `BLINKING` | Casts an expanding **Stillwater Ripple** across the lake that rings a harmonic bell and awakens nearby blossoms. |
| **Talking Detection** | `TALKING` | Surfaced live in the bio-signals HUD (`Voice: Quiet / Active`). |

---

## Accessibility & Everyday Wellbeing Design
- **100% Hands-Free Play:** Designed so people experiencing motor fatigue, RSI, or screen tension can play and unwind without touching a mouse or keyboard.
- **Inclusive Assist Controls:** Optional keyboard & click assist (`↑`/`↓` or `W`/`S` to glide, `Space`/Click for ripples, `B` for bloom aura), **Reduced Motion** mode, **High-Contrast HUD**, and an optional **6-bpm Moon Breath Pacer**.
- **Non-Medical Disclaimer:** Breathbound is an interactive game and everyday calm experience. It is **not** a medical device and does not diagnose, treat, or support medical decision-making.

---

## Setup & Running Locally

### Prerequisites
- **Node.js 20+** (tested on Node 23)
- A **Presage SmartSpectra API key** from [physiology.presagetech.com](https://physiology.presagetech.com/auth/register)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Your API Key (Optional `.env` or In-App)
You can either paste your API key into the in-app setup modal on launch, or create a `.env` file:
```bash
cp .env.example .env
# Edit .env and set SMARTSPECTRA_API_KEY=your_key_here
```

### 3. Run the App

#### On Apple Silicon macOS (`darwin-arm64`), Linux (`linux-x64` / `linux-arm64`), or Windows (`win32-x64`)
`@smartspectra/node-sdk` runs natively in-process:
```bash
npm start
```

#### On Intel macOS (`darwin-x64`)
`@smartspectra/node-sdk` ships prebuilt native binaries for `darwin-arm64`, `linux-x64`, `linux-arm64`, and `win32-x64`. On Intel Macs, Breathbound automatically connects to an included local `linux/amd64` Docker sidecar (`127.0.0.1:47821`, loopback-only) that runs `@smartspectra/node-sdk` natively at full x86_64 speed:
```bash
# Terminal 1: Start the local SmartSpectra sidecar
docker compose up -d

# Terminal 2: Launch the Electron app
npm start
```

---

## Demo
[Watch the live demo video](https://dejetem.github.io/Breathbound/demo/) ([raw `.webm`](https://github.com/dejetem/Breathbound/raw/main/demo/breathbound-demo.webm))

---

## Architecture Overview (TypeScript)
- [src/shared/types.ts](src/shared/types.ts): Shared strict TypeScript interfaces for app state, SmartSpectra metric summaries, IPC payloads, and preload bridge.
- [src/main/index.ts](src/main/index.ts): Electron main process, permission gating (camera access is denied until explicit in-app consent is granted), and secure IPC handlers.
- [src/main/sdk-bridge.ts](src/main/sdk-bridge.ts): Unified SmartSpectra SDK bridge — uses `@smartspectra/node-sdk` (`SmartSpectraSDK`, `useCustomInput`, `sendFrame`, `decodeMetrics`) directly in-process on supported native platforms, or seamlessly over localhost TCP ([src/main/protocol.ts](src/main/protocol.ts)) to [sidecar/server.ts](sidecar/server.ts) on Intel macOS.
- [src/main/storage.ts](src/main/storage.ts): Local-only preferences, consent record, optional session reflections, and 1-click **Delete All Local Data**.
- [src/preload/index.ts](src/preload/index.ts): Sandboxed `contextBridge` API (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
- [src/renderer/game.ts](src/renderer/game.ts): Layered 2D canvas sanctuary (aurora sky, parallax mountains, mirror lake, koi, lotuses, fireflies, paper lantern, breath ribbon, ripples).
- [src/renderer/audio.ts](src/renderer/audio.ts): WebAudio generative pentatonic soundscape modulated by breath and HRV coherence.
- [src/renderer/app.ts](src/renderer/app.ts): Consent modal, privacy & accessibility drawer, 30fps RGB frame streaming, and live sparkline HUD.

### Useful Scripts
- `npm run typecheck` — Strict TypeScript check across main, preload, renderer, and sidecar (`tsconfig.*.json`)
- `npm run build` — Compiles main, preload, and renderer to `dist/`
- `npm start` — Builds TypeScript and launches Electron

---

## Consent, Privacy & Data Handling
- **Explicit Pre-Camera Consent:** The webcam never activates on launch. Users must explicitly click *Grant Consent & Begin Live Session* (or choose *Explore Without Camera* to try Preview Mode).
- **Instant Shutter & Revocation:** A one-click **Pause Camera** button in the top bar stops both the webcam stream and the SmartSpectra session immediately; users can also revoke consent anytime from the Privacy & Accessibility drawer.
- **No Video Storage or Sharing:** Raw frames are processed in memory and never recorded, stored, or uploaded by Breathbound.
- **Presage SDK Telemetry:** Controlled explicitly via `enableTelemetry` in `SmartSpectraSDK` options — **disabled by default (`false`)**, with an opt-in toggle in both the consent modal and Privacy drawer.
- **Local Data & 1-Click Deletion:** Session reflections are opt-in, stored only in the local Electron `userData` JSON file, and removable in one click via **Delete All Local Data**.
- **No External AI Services:** Breathbound does not send any user data to third-party AI APIs.
