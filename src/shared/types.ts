export interface AccessibilitySettings {
  reducedMotion: boolean;
  highContrastHud: boolean;
  keyboardAssist: boolean;
  soundEnabled: boolean;
}

export interface SessionReflection {
  vista: string;
  blossoms: number;
  fireflies: number;
  harmony: number;
  endedAt: number;
}

export interface AppState {
  consentGranted: boolean;
  consentTimestamp: number | null;
  enableTelemetry: boolean;
  saveSessionReflections: boolean;
  apiKey: string;
  accessibility: AccessibilitySettings;
  reflections: SessionReflection[];
}

export interface PublicAppState extends AppState {
  hasEnvApiKey: boolean;
  hasEffectiveApiKey: boolean;
  apiKeyMasked: string;
}

export type AppStatePatch = Partial<Omit<AppState, 'accessibility'>> & {
  accessibility?: Partial<AccessibilitySettings>;
};

export interface HrvSummary {
  rmssd: number;
  sdnn: number;
  meanNn: number;
  baevsky: number;
  confidence: number;
  stable: boolean;
}

export interface ExpressionSummary {
  name: string;
  confidence: number;
}

export interface SmartSpectraSummary {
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
    hrv: HrvSummary | null;
  };
  face: {
    blinking: boolean;
    talking: boolean;
    happyConfidence: number;
    topExpression: ExpressionSummary | null;
  };
}

export interface ValidationEvent {
  code: number;
  timestampUs: number;
  hint: string;
}

export interface SdkErrorEvent {
  code: number;
  message: string;
  retryable: boolean;
}

export type SdkRuntimeMode = 'native' | 'sidecar';

export interface RuntimeInfo {
  platformArch: string;
  mode: SdkRuntimeMode;
  supportsNative: boolean;
  sidecarPort: number;
  running: boolean;
}

export interface CameraAccessResult {
  granted: boolean;
  status?: string;
  reason?: string;
}

export interface StartSdkOptions {
  apiKey?: string;
  enableTelemetry?: boolean;
}

export interface StartSdkResult {
  mode: SdkRuntimeMode;
}

export interface FramePayload {
  rgb: Uint8Array | Buffer;
  width: number;
  height: number;
  timestampUs: number;
}

export interface BreathboundApi {
  state: {
    get: () => Promise<PublicAppState>;
    update: (patch: AppStatePatch) => Promise<PublicAppState>;
    appendReflection: (entry: SessionReflection) => Promise<{ reflections: SessionReflection[] }>;
    deleteAll: () => Promise<PublicAppState>;
  };
  camera: {
    requestAccess: () => Promise<CameraAccessResult>;
  };
  sdk: {
    info: () => Promise<RuntimeInfo>;
    start: (opts?: StartSdkOptions) => Promise<StartSdkResult>;
    stop: () => Promise<{ ok: boolean }>;
    sendFrame: (rgb: Uint8Array, width: number, height: number, timestampUs: number) => void;
    onMetrics: (cb: (summary: SmartSpectraSummary) => void) => () => void;
    onValidation: (cb: (status: ValidationEvent) => void) => () => void;
    onProcessingStatus: (cb: (status: number) => void) => () => void;
    onError: (cb: (err: SdkErrorEvent) => void) => () => void;
  };
}
