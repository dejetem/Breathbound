// Localhost-only SmartSpectra SDK sidecar for Intel macOS (darwin-x64) hosts.
// Runs natively inside a linux/amd64 container with @smartspectra/node-sdk (linux-x64).

import net from 'node:net';
import {
  SmartSpectraSDK,
  FrameTransform,
  PixelFormat,
  MetricType,
  SmartSpectraLogLevel,
  breathingMetrics,
  cardioMetrics,
  decodeMetrics,
} from '@smartspectra/node-sdk';
import type { decodeMetrics as DecodeMetricsFn } from '@smartspectra/node-sdk/messages';

type DecodedMetricsPayload = Partial<ReturnType<typeof DecodeMetricsFn>>;
import {
  MSG_JSON,
  MSG_FRAME,
  encodeJsonMessage,
  createFrameParser,
} from '../src/main/protocol';
import type { ExpressionSummary, SmartSpectraSummary } from '../src/shared/types';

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

function summarizeDecodedMetrics(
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

const PORT = Number(process.env.SMARTSPECTRA_SIDECAR_PORT || 47821);

const server = net.createServer((socket) => {
  socket.setNoDelay(true);
  let sdk: SmartSpectraSDK | null = null;

  const sendEvent = (event: string, payload: unknown): void => {
    if (!socket.destroyed) {
      socket.write(encodeJsonMessage({ event, payload }));
    }
  };

  const cleanupSdk = async (): Promise<void> => {
    if (!sdk) return;
    const ref = sdk;
    sdk = null;
    try {
      await ref.stopAsync();
    } catch {
      // ignore
    }
    try {
      await ref.destroy();
    } catch {
      // ignore
    }
  };

  const parse = createFrameParser((msg) => {
    if (msg.type === MSG_JSON && msg.data) {
      const cmd = msg.data.cmd as string | undefined;
      if (cmd === 'start') {
        const apiKey = String(msg.data.apiKey ?? '');
        const enableTelemetry = Boolean(msg.data.enableTelemetry);
        void cleanupSdk().then(() => {
          try {
            const requestedMetrics: number[] = [
              ...breathingMetrics,
              ...cardioMetrics,
              MetricType.BLINKING,
              MetricType.TALKING,
              MetricType.EXPRESSIONS,
            ];
            sdk = new SmartSpectraSDK({
              apiKey,
              requestedMetrics,
              enableTelemetry,
              logLevel: SmartSpectraLogLevel.kWarning,
            });
            sdk.on('processingStatus', (status: number) => sendEvent('processingStatus', status));
            sdk.on('validationStatus', (code: number, timestampUs: number, hint: string) =>
              sendEvent('validationStatus', { code, timestampUs, hint })
            );
            sdk.on('metrics', (buf: Buffer, timestampUs: number) => {
              try {
                const decoded = decodeMetrics(buf);
                if (Buffer.isBuffer(decoded)) return;
                sendEvent(
                  'metrics',
                  summarizeDecodedMetrics(decoded as DecodedMetricsPayload, timestampUs)
                );
              } catch (err) {
                const message = err instanceof Error ? err.message : String(err);
                sendEvent('error', { code: -1, message, retryable: true });
              }
            });
            sdk.on('error', (code: number, message: string, retryable: boolean) =>
              sendEvent('error', { code, message, retryable })
            );
            sdk.useCustomInput(FrameTransform.kNone);
            sdk.start();
            sendEvent('started', { ok: true });
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            sendEvent('startError', { message });
          }
        });
      } else if (cmd === 'stop') {
        void cleanupSdk();
      }
    } else if (msg.type === MSG_FRAME && sdk) {
      try {
        sdk.sendFrame(
          msg.rgb,
          msg.width,
          msg.height,
          msg.width * 3,
          PixelFormat.kRGB,
          msg.timestampUs
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        sendEvent('error', { code: -3, message, retryable: true });
      }
    }
  });

  socket.on('data', parse);
  socket.on('close', () => void cleanupSdk());
  socket.on('error', () => void cleanupSdk());
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Breathbound Sidecar] SmartSpectra linux-x64 bridge listening on port ${PORT}`);
});
