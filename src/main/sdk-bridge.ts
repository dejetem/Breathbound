import EventEmitter from 'node:events';
import net from 'node:net';
import type { PixelFormat as PixelFormatType, SmartSpectraSDK as SmartSpectraSDKClass } from '@smartspectra/node-sdk';
import type { decodeMetrics as DecodeMetricsFn } from '@smartspectra/node-sdk/messages';

export type DecodedMetricsPayload = Partial<ReturnType<typeof DecodeMetricsFn>>;
import {
  MSG_JSON,
  encodeJsonMessage,
  encodeVideoFrame,
  createFrameParser,
} from './protocol';
import type {
  ExpressionSummary,
  RuntimeInfo,
  SdkErrorEvent,
  SdkRuntimeMode,
  SmartSpectraSummary,
  StartSdkResult,
  ValidationEvent,
} from '../shared/types';

const NATIVE_PLATFORMS = new Set([
  'darwin-arm64',
  'linux-x64',
  'linux-arm64',
  'win32-x64',
]);

const EXPRESSION_NAMES: Record<number, string> = {
  0: 'unspecified',
  1: 'angry',
  2: 'contempt',
  3: 'disgust',
  4: 'fear',
  5: 'happy',
  6: 'neutral',
  7: 'sad',
  8: 'surprise',
};

export function currentPlatformArch(): string {
  return `${process.platform}-${process.arch}`;
}

export function supportsNativeSdk(): boolean {
  return NATIVE_PLATFORMS.has(currentPlatformArch()) || Boolean(process.env.SMARTSPECTRA_CAPI_PATH);
}

export function summarizeDecodedMetrics(
  decoded: DecodedMetricsPayload | null | undefined,
  timestampUs: number
): SmartSpectraSummary {
  const breathingRate = decoded?.breathing?.rate?.at(-1) ?? null;
  const upperTraces = decoded?.breathing?.upperTrace ?? [];
  const lowerTraces = decoded?.breathing?.lowerTrace ?? [];
  const pulseRate = decoded?.cardio?.pulseRate?.at(-1) ?? null;
  const pressureTraces = decoded?.cardio?.arterialPressureTrace ?? [];
  const hrv = decoded?.cardio?.hrv?.at(-1) ?? null;
  const blinking = decoded?.face?.blinking?.at(-1) ?? null;
  const talking = decoded?.face?.talking?.at(-1) ?? null;
  const expression = decoded?.face?.expression?.at(-1) ?? null;

  let topExpression: ExpressionSummary | null = null;
  let happyConfidence = 0;
  if (expression?.scores?.length) {
    for (const s of expression.scores) {
      const name = EXPRESSION_NAMES[Number(s.type ?? 0)] ?? 'unknown';
      const conf = Number(s.confidence ?? 0);
      if (name === 'happy') happyConfidence = conf;
      if (!topExpression || conf > topExpression.confidence) {
        topExpression = { name, confidence: conf };
      }
    }
  }

  return {
    timestampUs,
    breathing: {
      rate: breathingRate?.value != null ? Number(breathingRate.value) : null,
      rateConfidence: breathingRate?.confidence != null ? Number(breathingRate.confidence) : 0,
      rateStable: Boolean(breathingRate?.stable),
      upperTrace: upperTraces.slice(-16).map((p) => Number(p.value ?? 0)),
      lowerTrace: lowerTraces.slice(-8).map((p) => Number(p.value ?? 0)),
    },
    cardio: {
      pulseRate: pulseRate?.value != null ? Number(pulseRate.value) : null,
      pulseConfidence: pulseRate?.confidence != null ? Number(pulseRate.confidence) : 0,
      pulseStable: Boolean(pulseRate?.stable),
      plethTrace: pressureTraces.slice(-24).map((p) => Number(p.value ?? 0)),
      hrv: hrv
        ? {
            rmssd: Number(hrv.rmssd ?? 0),
            sdnn: Number(hrv.sdnn ?? 0),
            meanNn: Number(hrv.meanNn ?? 0),
            baevsky: Number(hrv.baevsky ?? 0),
            confidence: Number(hrv.confidence ?? 0),
            stable: Boolean(hrv.stable),
          }
        : null,
    },
    face: {
      blinking: Boolean(blinking?.detected),
      talking: Boolean(talking?.detected),
      happyConfidence,
      topExpression,
    },
  };
}

export class SmartSpectraBridge extends EventEmitter {
  public readonly mode: SdkRuntimeMode;
  private sdk: SmartSpectraSDKClass | null = null;
  private pixelFormat: typeof PixelFormatType | null = null;
  private socket: net.Socket | null = null;
  private running = false;
  private lastTimestampUs = 0;
  private readonly sidecarPort: number;

  constructor() {
    super();
    this.mode = supportsNativeSdk() ? 'native' : 'sidecar';
    this.sidecarPort = Number(process.env.SMARTSPECTRA_SIDECAR_PORT || 47821);
  }

  public getRuntimeInfo(): RuntimeInfo {
    return {
      platformArch: currentPlatformArch(),
      mode: this.mode,
      supportsNative: supportsNativeSdk(),
      sidecarPort: this.sidecarPort,
      running: this.running,
    };
  }

  public async start({
    apiKey,
    enableTelemetry = false,
  }: {
    apiKey: string;
    enableTelemetry?: boolean;
  }): Promise<StartSdkResult> {
    await this.stop();

    if (!apiKey || !apiKey.trim()) {
      throw new Error('SmartSpectra API key is required to start live sensing.');
    }

    this.lastTimestampUs = 0;

    if (this.mode === 'native') {
      return this.startNative({ apiKey: apiKey.trim(), enableTelemetry });
    }
    return this.startSidecar({ apiKey: apiKey.trim(), enableTelemetry });
  }

  private async startNative({
    apiKey,
    enableTelemetry,
  }: {
    apiKey: string;
    enableTelemetry: boolean;
  }): Promise<StartSdkResult> {
    // Lazy-require so unsupported platforms (e.g. darwin-x64) never trigger koffi load
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sdkModule = require('@smartspectra/node-sdk') as typeof import('@smartspectra/node-sdk');
    const {
      SmartSpectraSDK,
      FrameTransform,
      PixelFormat,
      MetricType,
      SmartSpectraLogLevel,
      breathingMetrics,
      cardioMetrics,
      decodeMetrics,
    } = sdkModule;

    this.pixelFormat = PixelFormat;

    const requestedMetrics: number[] = [
      ...breathingMetrics,
      ...cardioMetrics,
      MetricType.BLINKING,
      MetricType.TALKING,
      MetricType.EXPRESSIONS,
    ];

    const sdk = new SmartSpectraSDK({
      apiKey,
      requestedMetrics,
      enableTelemetry: Boolean(enableTelemetry),
      logLevel: SmartSpectraLogLevel.kWarning,
    });

    sdk.on('processingStatus', (status: number) => {
      this.emit('processingStatus', status);
    });

    sdk.on('validationStatus', (code: number, timestampUs: number, hint: string) => {
      const payload: ValidationEvent = { code, timestampUs, hint };
      this.emit('validationStatus', payload);
    });

    sdk.on('metrics', (buf: Buffer, timestampUs: number) => {
      try {
        const decoded = decodeMetrics(buf);
        if (Buffer.isBuffer(decoded)) return;
        const summary = summarizeDecodedMetrics(decoded as DecodedMetricsPayload, timestampUs);
        this.emit('metrics', summary);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const errorEvent: SdkErrorEvent = {
          code: -1,
          message: `Decode error: ${message}`,
          retryable: true,
        };
        this.emit('error', errorEvent);
      }
    });

    sdk.on('error', (code: number, message: string, retryable: boolean) => {
      const errorEvent: SdkErrorEvent = { code, message, retryable };
      this.emit('error', errorEvent);
    });

    sdk.useCustomInput(FrameTransform.kNone);
    sdk.start();

    this.sdk = sdk;
    this.running = true;
    return { mode: 'native' };
  }

  private async startSidecar({
    apiKey,
    enableTelemetry,
  }: {
    apiKey: string;
    enableTelemetry: boolean;
  }): Promise<StartSdkResult> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const socket = net.createConnection({ host: '127.0.0.1', port: this.sidecarPort });
      socket.setNoDelay(true);

      const parse = createFrameParser((msg) => {
        if (msg.type !== MSG_JSON || !msg.data) return;
        const event = msg.data.event as string | undefined;
        const payload = msg.data.payload;

        if (event === 'started') {
          this.running = true;
          if (!settled) {
            settled = true;
            resolve({ mode: 'sidecar' });
          }
        } else if (event === 'startError') {
          if (!settled) {
            settled = true;
            const errMsg =
              typeof (payload as { message?: string } | undefined)?.message === 'string'
                ? (payload as { message: string }).message
                : 'Sidecar failed to start SmartSpectra SDK';
            reject(new Error(errMsg));
          }
        } else if (
          event === 'metrics' ||
          event === 'validationStatus' ||
          event === 'processingStatus' ||
          event === 'error'
        ) {
          this.emit(event, payload);
        }
      });

      socket.on('connect', () => {
        socket.write(
          encodeJsonMessage({
            cmd: 'start',
            apiKey,
            enableTelemetry: Boolean(enableTelemetry),
          })
        );
      });

      socket.on('data', parse);

      socket.on('error', (err: NodeJS.ErrnoException) => {
        if (!settled) {
          settled = true;
          reject(
            new Error(
              `Could not reach local SmartSpectra sidecar on 127.0.0.1:${this.sidecarPort}. ` +
                `On Intel macOS (darwin-x64), start it with "docker compose up -d". (${err.code || err.message})`
            )
          );
        } else {
          const errorEvent: SdkErrorEvent = {
            code: -2,
            message: `Sidecar connection error: ${err.message}`,
            retryable: true,
          };
          this.emit('error', errorEvent);
        }
      });

      socket.on('close', () => {
        this.running = false;
        this.socket = null;
      });

      this.socket = socket;
    });
  }

  public sendFrame(rgbBuffer: Buffer, width: number, height: number, timestampUs: number): void {
    if (!this.running) return;

    // Guarantee strictly monotonic timestamps in microseconds
    let ts = Math.round(timestampUs);
    if (ts <= this.lastTimestampUs) {
      ts = this.lastTimestampUs + 1000;
    }
    this.lastTimestampUs = ts;

    if (this.mode === 'native' && this.sdk && this.pixelFormat) {
      try {
        this.sdk.sendFrame(rgbBuffer, width, height, width * 3, this.pixelFormat.kRGB, ts);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.emit('error', { code: -3, message, retryable: true } satisfies SdkErrorEvent);
      }
    } else if (this.mode === 'sidecar' && this.socket && !this.socket.destroyed) {
      // Drop frame if TCP write buffer is backed up to avoid latency buildup
      if (this.socket.writableLength < 2 * 1024 * 1024) {
        this.socket.write(encodeVideoFrame(rgbBuffer, width, height, ts));
      }
    }
  }

  public async stop(): Promise<void> {
    this.running = false;
    if (this.sdk) {
      const sdk = this.sdk;
      this.sdk = null;
      try {
        await sdk.stopAsync();
      } catch {
        // ignore stop errors on teardown
      }
      try {
        await sdk.destroy();
      } catch {
        // ignore destroy errors on teardown
      }
    }
    if (this.socket) {
      const sock = this.socket;
      this.socket = null;
      try {
        if (!sock.destroyed) {
          sock.write(encodeJsonMessage({ cmd: 'stop' }));
          sock.end();
        }
      } catch {
        // ignore
      }
    }
  }
}
