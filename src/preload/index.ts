import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppStatePatch,
  BreathboundApi,
  SdkErrorEvent,
  SessionReflection,
  SmartSpectraSummary,
  StartSdkOptions,
  ValidationEvent,
} from '../shared/types';

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: BreathboundApi = {
  state: {
    get: () => ipcRenderer.invoke('state:get'),
    update: (patch: AppStatePatch) => ipcRenderer.invoke('state:update', patch),
    appendReflection: (entry: SessionReflection) =>
      ipcRenderer.invoke('state:appendReflection', entry),
    deleteAll: () => ipcRenderer.invoke('state:deleteAll'),
  },
  camera: {
    requestAccess: () => ipcRenderer.invoke('camera:requestAccess'),
  },
  sdk: {
    info: () => ipcRenderer.invoke('sdk:info'),
    start: (opts?: StartSdkOptions) => ipcRenderer.invoke('sdk:start', opts),
    stop: () => ipcRenderer.invoke('sdk:stop'),
    sendFrame: (rgb: Uint8Array, width: number, height: number, timestampUs: number) =>
      ipcRenderer.send('sdk:frame', { rgb, width, height, timestampUs }),
    onMetrics: (cb: (summary: SmartSpectraSummary) => void) => subscribe('sdk:metrics', cb),
    onValidation: (cb: (status: ValidationEvent) => void) => subscribe('sdk:validation', cb),
    onProcessingStatus: (cb: (status: number) => void) => subscribe('sdk:processingStatus', cb),
    onError: (cb: (err: SdkErrorEvent) => void) => subscribe('sdk:error', cb),
  },
};

contextBridge.exposeInMainWorld('breathbound', api);
