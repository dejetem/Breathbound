interface RendererAccessibilitySettings {
  reducedMotion: boolean;
  highContrastHud: boolean;
  keyboardAssist: boolean;
  soundEnabled: boolean;
}

interface RendererSessionReflection {
  vista: string;
  blossoms: number;
  fireflies: number;
  harmony: number;
  endedAt: number;
}

interface RendererPublicAppState {
  consentGranted: boolean;
  consentTimestamp: number | null;
  enableTelemetry: boolean;
  saveSessionReflections: boolean;
  apiKey: string;
  accessibility: RendererAccessibilitySettings;
  reflections: RendererSessionReflection[];
  hasEnvApiKey: boolean;
  hasEffectiveApiKey: boolean;
  apiKeyMasked: string;
}

interface RendererAppStatePatch {
  consentGranted?: boolean;
  consentTimestamp?: number | null;
  enableTelemetry?: boolean;
  saveSessionReflections?: boolean;
  apiKey?: string;
  accessibility?: Partial<RendererAccessibilitySettings>;
}

interface RendererSmartSpectraSummary {
  timestampUs: number;
  breathing: {
    rate: number | null;
    rateConfidence: number;
    rateStable: boolean;
    upperTrace: number[];
    lowerTrace: number[];
  };
  cardio: {
    pulseRate: number | null;
    pulseConfidence: number;
    pulseStable: boolean;
    plethTrace: number[];
    hrv: {
      rmssd: number;
      sdnn: number;
      meanNn: number;
      baevsky: number;
      confidence: number;
      stable: boolean;
    } | null;
  };
  face: {
    blinking: boolean;
    talking: boolean;
    happyConfidence: number;
    topExpression: { name: string; confidence: number } | null;
  };
}

interface RendererValidationEvent {
  code: number;
  timestampUs: number;
  hint: string;
}

interface RendererSdkErrorEvent {
  code: number;
  message: string;
  retryable: boolean;
}

interface RendererRuntimeInfo {
  platformArch: string;
  mode: 'native' | 'sidecar';
  supportsNative: boolean;
  sidecarPort: number;
  running: boolean;
}

interface RendererBreathboundApi {
  state: {
    get: () => Promise<RendererPublicAppState>;
    update: (patch: RendererAppStatePatch) => Promise<RendererPublicAppState>;
    appendReflection: (
      entry: RendererSessionReflection
    ) => Promise<{ reflections: RendererSessionReflection[] }>;
    deleteAll: () => Promise<RendererPublicAppState>;
  };
  camera: {
    requestAccess: () => Promise<{ granted: boolean; status?: string; reason?: string }>;
  };
  sdk: {
    info: () => Promise<RendererRuntimeInfo>;
    start: (opts?: { apiKey?: string; enableTelemetry?: boolean }) => Promise<{ mode: 'native' | 'sidecar' }>;
    stop: () => Promise<{ ok: boolean }>;
    sendFrame: (rgb: Uint8Array, width: number, height: number, timestampUs: number) => void;
    onMetrics: (cb: (summary: RendererSmartSpectraSummary) => void) => () => void;
    onValidation: (cb: (status: RendererValidationEvent) => void) => () => void;
    onProcessingStatus: (cb: (status: number) => void) => () => void;
    onError: (cb: (err: RendererSdkErrorEvent) => void) => () => void;
  };
}

interface Window {
  breathbound: RendererBreathboundApi;
  webkitAudioContext?: typeof AudioContext;
}
