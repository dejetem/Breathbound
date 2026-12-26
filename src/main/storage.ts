import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { AppState, AppStatePatch, SessionReflection } from '../shared/types';

const DEFAULT_STATE: AppState = {
  consentGranted: false,
  consentTimestamp: null,
  enableTelemetry: false, // Privacy-first default; user can opt in/out explicitly in consent modal
  saveSessionReflections: false,
  apiKey: '',
  accessibility: {
    reducedMotion: false,
    highContrastHud: false,
    keyboardAssist: true,
    soundEnabled: true,
  },
  reflections: [],
};

export function getStorePath(): string {
  return path.join(app.getPath('userData'), 'breathbound-local-state.json');
}

export function loadState(): AppState {
  try {
    const filePath = getStorePath();
    if (!fs.existsSync(filePath)) {
      return structuredClone(DEFAULT_STATE);
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<AppState>;
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      accessibility: {
        ...DEFAULT_STATE.accessibility,
        ...(parsed.accessibility ?? {}),
      },
      reflections: Array.isArray(parsed.reflections) ? parsed.reflections : [],
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

export function saveState(nextState: AppState): AppState {
  const filePath = getStorePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(nextState, null, 2), 'utf8');
  return nextState;
}

export function updateState(patch: AppStatePatch): AppState {
  const current = loadState();
  const merged: AppState = {
    ...current,
    ...patch,
    accessibility: {
      ...current.accessibility,
      ...(patch.accessibility ?? {}),
    },
  };
  return saveState(merged);
}

export function appendReflection(entry: SessionReflection): AppState {
  const current = loadState();
  if (!current.saveSessionReflections) {
    return current;
  }
  const next: AppState = {
    ...current,
    reflections: [entry, ...current.reflections].slice(0, 30),
  };
  return saveState(next);
}

export function deleteAllLocalData(): AppState {
  const filePath = getStorePath();
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
  return structuredClone(DEFAULT_STATE);
}

export function getEffectiveApiKey(): string {
  const state = loadState();
  return (state.apiKey || process.env.SMARTSPECTRA_API_KEY || '').trim();
}
