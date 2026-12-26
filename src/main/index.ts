import 'dotenv/config';
import path from 'node:path';
import { app, BrowserWindow, ipcMain, session, systemPreferences } from 'electron';
import { SmartSpectraBridge } from './sdk-bridge';
import {
  loadState,
  updateState,
  appendReflection,
  deleteAllLocalData,
  getEffectiveApiKey,
} from './storage';
import type {
  AppState,
  AppStatePatch,
  CameraAccessResult,
  FramePayload,
  PublicAppState,
  SdkErrorEvent,
  SessionReflection,
  SmartSpectraSummary,
  StartSdkOptions,
  ValidationEvent,
} from '../shared/types';

let mainWindow: BrowserWindow | null = null;
const bridge = new SmartSpectraBridge();

function toPublicState(state: AppState): PublicAppState {
  const effectiveKey = getEffectiveApiKey();
  return {
    ...state,
    hasEnvApiKey: Boolean(process.env.SMARTSPECTRA_API_KEY),
    hasEffectiveApiKey: Boolean(effectiveKey),
    apiKeyMasked: effectiveKey
      ? `${effectiveKey.slice(0, 6)}••••••${effectiveKey.slice(-4)}`
      : '',
    apiKey: '', // Never echo raw key back over IPC
  };
}

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send(channel, payload);
  }
}

bridge.on('metrics', (summary: SmartSpectraSummary) => sendToRenderer('sdk:metrics', summary));
bridge.on('validationStatus', (status: ValidationEvent) => sendToRenderer('sdk:validation', status));
bridge.on('processingStatus', (status: number) => sendToRenderer('sdk:processingStatus', status));
bridge.on('error', (err: SdkErrorEvent) => sendToRenderer('sdk:error', err));

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#070d19',
    titleBarStyle: 'hiddenInset',
    title: 'Breathbound: Stillwater',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('closed', () => {
    void bridge.stop();
    mainWindow = null;
  });
}

function registerIpc(): void {
  ipcMain.handle('state:get', (): PublicAppState => toPublicState(loadState()));

  ipcMain.handle('state:update', (_event, patch: AppStatePatch): PublicAppState => {
    const safePatch: AppStatePatch = { ...patch };
    if (typeof safePatch.apiKey === 'string' && safePatch.apiKey.trim() === '') {
      delete safePatch.apiKey;
    }
    return toPublicState(updateState(safePatch));
  });

  ipcMain.handle('state:appendReflection', (_event, entry: SessionReflection) => {
    const updated = appendReflection(entry);
    return { reflections: updated.reflections };
  });

  ipcMain.handle('state:deleteAll', async (): Promise<PublicAppState> => {
    await bridge.stop();
    return toPublicState(deleteAllLocalData());
  });

  ipcMain.handle('sdk:info', () => bridge.getRuntimeInfo());

  ipcMain.handle('camera:requestAccess', async (): Promise<CameraAccessResult> => {
    const state = loadState();
    if (!state.consentGranted) {
      return { granted: false, reason: 'In-app consent has not been granted yet.' };
    }
    if (process.platform === 'darwin') {
      const status = systemPreferences.getMediaAccessStatus('camera');
      if (status === 'granted') {
        return { granted: true, status };
      }
      const granted = await systemPreferences.askForMediaAccess('camera');
      return { granted, status: granted ? 'granted' : 'denied' };
    }
    return { granted: true, status: 'granted' };
  });

  ipcMain.handle('sdk:start', async (_event, opts: StartSdkOptions = {}) => {
    const state = loadState();
    if (!state.consentGranted) {
      throw new Error('Camera consent must be granted before starting SmartSpectra.');
    }
    const apiKey = (opts.apiKey || '').trim() || getEffectiveApiKey();
    const enableTelemetry =
      typeof opts.enableTelemetry === 'boolean' ? opts.enableTelemetry : state.enableTelemetry;
    return bridge.start({ apiKey, enableTelemetry });
  });

  ipcMain.handle('sdk:stop', async () => {
    await bridge.stop();
    return { ok: true };
  });

  ipcMain.on('sdk:frame', (_event, payload: FramePayload) => {
    if (!payload?.rgb || !payload.width || !payload.height) return;
    const { rgb, width, height, timestampUs } = payload;
    const buf = Buffer.isBuffer(rgb)
      ? rgb
      : Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength);
    bridge.sendFrame(buf, width, height, timestampUs);
  });
}

void app.whenReady().then(() => {
  // Gate browser-level camera permission behind our explicit in-app consent flag
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media') {
      const state = loadState();
      callback(Boolean(state.consentGranted));
      return;
    }
    callback(false);
  });

  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  void bridge.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
