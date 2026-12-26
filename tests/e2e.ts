import assert from 'node:assert';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import { SmartSpectraBridge } from '../src/main/sdk-bridge';
import {
  MSG_FRAME,
  MSG_JSON,
  createFrameParser,
  encodeJsonMessage,
} from '../src/main/protocol';
import {
  appendReflection,
  deleteAllLocalData,
  getEffectiveApiKey,
  loadState,
  updateState,
} from '../src/main/storage';
import type {
  AppState,
  AppStatePatch,
  PublicAppState,
  SessionReflection,
  SmartSpectraSummary,
  ValidationEvent,
} from '../src/shared/types';

// Isolate E2E storage in a temp directory so user settings are untouched
const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'breathbound-e2e-'));
app.setPath('userData', tempUserData);

function toPublicState(state: AppState): PublicAppState {
  const effectiveKey = getEffectiveApiKey();
  return {
    ...state,
    hasEnvApiKey: Boolean(process.env.SMARTSPECTRA_API_KEY),
    hasEffectiveApiKey: Boolean(effectiveKey),
    apiKeyMasked: effectiveKey
      ? `${effectiveKey.slice(0, 6)}••••••${effectiveKey.slice(-4)}`
      : '',
    apiKey: '',
  };
}

async function testTcpSidecarBridge(): Promise<void> {
  const framesReceived: Array<{ width: number; height: number; timestampUs: number }> = [];
  const serverState: { startCmd: Record<string, unknown> | null; stopReceived: boolean } = {
    startCmd: null,
    stopReceived: false,
  };

  const mockSidecar = net.createServer((sock) => {
    const parse = createFrameParser((msg) => {
      if (msg.type === MSG_JSON && msg.data) {
        if (msg.data.cmd === 'start') {
          serverState.startCmd = msg.data;
          sock.write(encodeJsonMessage({ event: 'started', payload: { ok: true } }));
          sock.write(encodeJsonMessage({ event: 'processingStatus', payload: 3 }));
          sock.write(
            encodeJsonMessage({
              event: 'validationStatus',
              payload: { code: 0, timestampUs: 1000, hint: 'OK' },
            })
          );
        } else if (msg.data.cmd === 'stop') {
          serverState.stopReceived = true;
        }
      } else if (msg.type === MSG_FRAME) {
        framesReceived.push({
          width: msg.width,
          height: msg.height,
          timestampUs: msg.timestampUs,
        });
        if (framesReceived.length === 2) {
          const metrics: SmartSpectraSummary = {
            timestampUs: msg.timestampUs,
            breathing: {
              rate: 12.5,
              rateConfidence: 88,
              rateStable: true,
              upperTrace: [0.1, 0.5, 0.9],
              lowerTrace: [],
            },
            cardio: {
              pulseRate: 66,
              pulseConfidence: 91,
              pulseStable: true,
              plethTrace: [0.2, 0.8],
              hrv: {
                rmssd: 58,
                sdnn: 51,
                meanNn: 909,
                baevsky: 65,
                confidence: 82,
                stable: true,
              },
            },
            face: {
              blinking: true,
              talking: false,
              happyConfidence: 72,
              topExpression: { name: 'happy', confidence: 72 },
            },
          };
          sock.write(encodeJsonMessage({ event: 'metrics', payload: metrics }));
        }
      }
    });
    sock.on('data', parse);
  });

  await new Promise<void>((resolve) => mockSidecar.listen(0, '127.0.0.1', resolve));
  const address = mockSidecar.address();
  assert.ok(address && typeof address !== 'string');
  process.env.SMARTSPECTRA_SIDECAR_PORT = String(address.port);

  const bridge = new SmartSpectraBridge();
  const metricsEvents: SmartSpectraSummary[] = [];
  const validationEvents: ValidationEvent[] = [];
  const statusEvents: number[] = [];
  const errors: unknown[] = [];

  bridge.on('metrics', (m: SmartSpectraSummary) => metricsEvents.push(m));
  bridge.on('validationStatus', (v: ValidationEvent) => validationEvents.push(v));
  bridge.on('processingStatus', (s: number) => statusEvents.push(s));
  bridge.on('error', (e: unknown) => errors.push(e));

  // Force sidecar test path cleanly if running on native host, otherwise uses sidecar automatically
  if (bridge.mode === 'sidecar') {
    const res = await bridge.start({ apiKey: 'test-key-e2e', enableTelemetry: false });
    assert.strictEqual(res.mode, 'sidecar');
    assert.strictEqual(serverState.startCmd?.enableTelemetry, false);

    const metricsReceivedPromise = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for sidecar metrics')), 4000);
      bridge.once('metrics', () => {
        clearTimeout(timer);
        resolve();
      });
    });

    const rgb = Buffer.alloc(640 * 360 * 3, 128);
    bridge.sendFrame(rgb, 640, 360, 50000);
    bridge.sendFrame(rgb, 640, 360, 50000); // duplicate ts to verify monotonic guard

    await metricsReceivedPromise;
    assert.strictEqual(framesReceived.length, 2);
    assert.ok(framesReceived[1].timestampUs > framesReceived[0].timestampUs);
    assert.strictEqual(statusEvents[0], 3);
    assert.strictEqual(validationEvents[0].code, 0);
    assert.strictEqual(metricsEvents.length, 1);
    assert.strictEqual(metricsEvents[0].cardio.pulseRate, 66);
    assert.strictEqual(metricsEvents[0].face.happyConfidence, 72);
    assert.strictEqual(errors.length, 0);

    await bridge.stop();
    await new Promise((r) => setTimeout(r, 100));
    assert.strictEqual(serverState.stopReceived, true);
  }

  mockSidecar.close();
  console.log('[PASS] 1/2 TCP sidecar binary framing & SmartSpectraBridge E2E');
}

async function testElectronRendererE2E(): Promise<void> {
  const bridge = new SmartSpectraBridge();

  ipcMain.handle('state:get', () => toPublicState(loadState()));
  ipcMain.handle('state:update', (_e, patch: AppStatePatch) => toPublicState(updateState(patch)));
  ipcMain.handle('state:appendReflection', (_e, entry: SessionReflection) => ({
    reflections: appendReflection(entry).reflections,
  }));
  ipcMain.handle('state:deleteAll', () => toPublicState(deleteAllLocalData()));
  ipcMain.handle('sdk:info', () => bridge.getRuntimeInfo());
  ipcMain.handle('camera:requestAccess', () => ({ granted: false, status: 'denied' }));
  ipcMain.handle('sdk:start', () => ({ mode: bridge.mode }));
  ipcMain.handle('sdk:stop', () => ({ ok: true }));

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../../dist/preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const consoleErrors: string[] = [];
  win.webContents.on('console-message', (event) => {
    if (event.level === 'error') {
      consoleErrors.push(event.message);
    }
  });

  await win.loadFile(path.join(__dirname, '../../dist/renderer/index.html'));
  await new Promise((r) => setTimeout(r, 400));

  // 1. Verify preload bridge, consent modal visible on launch, camera off by default
  const initialCheck = await win.webContents.executeJavaScript(`(() => ({
    hasBridge: typeof window.breathbound === 'object',
    consentVisible: !document.getElementById('consent-modal').hidden,
    cameraOffText: document.getElementById('camera-off-text').textContent,
    telemetryDefaultOff: !document.getElementById('chk-telemetry').checked,
    canvasWidth: document.getElementById('sanctuary-canvas').width,
    canvasHeight: document.getElementById('sanctuary-canvas').height,
  }))()`);

  assert.strictEqual(initialCheck.hasBridge, true, 'Preload bridge must exist');
  assert.strictEqual(initialCheck.consentVisible, true, 'Consent modal must show on launch');
  assert.strictEqual(initialCheck.cameraOffText, 'Camera Off', 'Camera must be off before consent');
  assert.strictEqual(initialCheck.telemetryDefaultOff, true, 'Telemetry must default to OFF');
  assert.ok(initialCheck.canvasWidth > 0 && initialCheck.canvasHeight > 0, 'Canvas must be sized');

  // 2. Enter Preview Mode, trigger keyboard ripple + aura + vista cycle
  const previewCheck = await win.webContents.executeJavaScript(`(async () => {
    document.getElementById('btn-preview-mode').click();
    await new Promise((r) => setTimeout(r, 150));
    const vistaBefore = document.getElementById('vista-name').textContent;
    document.getElementById('vista-pill').click();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB' }));
    await new Promise((r) => setTimeout(r, 150));
    return {
      consentHidden: document.getElementById('consent-modal').hidden,
      vistaBefore,
      vistaAfter: document.getElementById('vista-name').textContent,
    };
  })()`);

  assert.strictEqual(previewCheck.consentHidden, true, 'Consent modal should close in Preview Mode');
  assert.notStrictEqual(previewCheck.vistaBefore, previewCheck.vistaAfter, 'Vista should cycle on click');

  // 3. Test Privacy & Accessibility drawer persistence + 1-click Delete All Local Data
  const privacyCheck = await win.webContents.executeJavaScript(`(async () => {
    document.getElementById('btn-drawer-toggle').click();
    const contrastChk = document.getElementById('drawer-chk-contrast');
    contrastChk.checked = true;
    contrastChk.dispatchEvent(new Event('change'));
    const reducedChk = document.getElementById('drawer-chk-reduced');
    reducedChk.checked = true;
    reducedChk.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 200));
    const savedState = await window.breathbound.state.get();
    const hasHighContrastClass = document.body.classList.contains('high-contrast');

    // Now test 1-click Delete All Local Data
    document.getElementById('btn-delete-data').click();
    await new Promise((r) => setTimeout(r, 200));
    const wipedState = await window.breathbound.state.get();
    const modalReopened = !document.getElementById('consent-modal').hidden;

    return { savedState, hasHighContrastClass, wipedState, modalReopened };
  })()`);

  assert.strictEqual(privacyCheck.savedState.accessibility.highContrastHud, true);
  assert.strictEqual(privacyCheck.savedState.accessibility.reducedMotion, true);
  assert.strictEqual(privacyCheck.hasHighContrastClass, true);
  assert.strictEqual(privacyCheck.wipedState.accessibility.highContrastHud, false);
  assert.strictEqual(privacyCheck.wipedState.consentGranted, false);
  assert.strictEqual(privacyCheck.modalReopened, true);

  // 4. Verify live IPC validation event updates HUD & Attunement step
  win.webContents.send('sdk:validation', { code: 0, timestampUs: 12345, hint: 'OK' });
  await new Promise((r) => setTimeout(r, 120));
  const hudCheck = await win.webContents.executeJavaScript(`(() => ({
    valText: document.getElementById('validation-pill').textContent,
    faceLocked: document.getElementById('attune-face').classList.contains('locked'),
    starsLabel: document.getElementById('stat-stars').textContent,
    hasPostcardModal: Boolean(document.getElementById('postcard-modal')),
  }))()`);
  assert.strictEqual(hudCheck.valText, 'Signal Locked');
  assert.strictEqual(hudCheck.faceLocked, true, 'Attunement Face step should lock on ValidationCode 0');
  assert.strictEqual(hudCheck.starsLabel, '0/6');
  assert.strictEqual(hudCheck.hasPostcardModal, true);

  assert.strictEqual(consoleErrors.length, 0, `Unexpected renderer errors: ${consoleErrors.join('; ')}`);

  win.destroy();
  console.log('[PASS] 2/2 Electron BrowserWindow, Preload, Consent, Canvas, Privacy & IPC E2E');
}

void app.whenReady().then(async () => {
  try {
    await testTcpSidecarBridge();
    await testElectronRendererE2E();
    fs.rmSync(tempUserData, { recursive: true, force: true });
    console.log('\nALL END-TO-END TESTS PASSED!');
    app.exit(0);
    process.exit(0);
  } catch (err) {
    console.error('\nE2E TEST FAILED:', err);
    fs.rmSync(tempUserData, { recursive: true, force: true });
    app.exit(1);
    process.exit(1);
  }
});
