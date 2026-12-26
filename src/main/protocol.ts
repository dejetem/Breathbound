// Lightweight length-prefixed framing for localhost TCP communication
// between Electron main process (Intel macOS) and the local linux-x64 SmartSpectra sidecar.
// Frame header: 5 bytes -> [type: uint8][payloadLength: uint32BE]
// Type 1 = JSON control/event message (UTF-8)
// Type 2 = Binary video frame: [width: uint16BE][height: uint16BE][tsUs: BigUInt64BE][rgb bytes...]

export const MSG_JSON = 1 as const;
export const MSG_FRAME = 2 as const;

export type ParsedProtocolMessage =
  | { type: typeof MSG_JSON; data?: Record<string, unknown>; error?: unknown }
  | {
      type: typeof MSG_FRAME;
      width: number;
      height: number;
      timestampUs: number;
      rgb: Buffer;
    };

export function encodeJsonMessage(obj: Record<string, unknown>): Buffer {
  const payload = Buffer.from(JSON.stringify(obj), 'utf8');
  const header = Buffer.allocUnsafe(5);
  header.writeUInt8(MSG_JSON, 0);
  header.writeUInt32BE(payload.length, 1);
  return Buffer.concat([header, payload]);
}

export function encodeVideoFrame(
  rgbBuffer: Buffer,
  width: number,
  height: number,
  timestampUs: number
): Buffer {
  const meta = Buffer.allocUnsafe(12);
  meta.writeUInt16BE(width, 0);
  meta.writeUInt16BE(height, 2);
  meta.writeBigUInt64BE(BigInt(Math.max(0, Math.round(timestampUs))), 4);

  const payloadLength = meta.length + rgbBuffer.length;
  const header = Buffer.allocUnsafe(5);
  header.writeUInt8(MSG_FRAME, 0);
  header.writeUInt32BE(payloadLength, 1);
  return Buffer.concat([header, meta, rgbBuffer]);
}

export function createFrameParser(
  onMessage: (msg: ParsedProtocolMessage) => void
): (chunk: Buffer) => void {
  let buffer: Buffer = Buffer.alloc(0);

  return function push(chunk: Buffer): void {
    buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);

    while (buffer.length >= 5) {
      const type = buffer.readUInt8(0);
      const length = buffer.readUInt32BE(1);
      if (buffer.length < 5 + length) {
        break;
      }
      const payload = buffer.subarray(5, 5 + length);
      buffer = buffer.subarray(5 + length);

      if (type === MSG_JSON) {
        try {
          const data = JSON.parse(payload.toString('utf8')) as Record<string, unknown>;
          onMessage({ type: MSG_JSON, data });
        } catch (error) {
          onMessage({ type: MSG_JSON, error });
        }
      } else if (type === MSG_FRAME && payload.length >= 12) {
        const width = payload.readUInt16BE(0);
        const height = payload.readUInt16BE(2);
        const timestampUs = Number(payload.readBigUInt64BE(4));
        const rgb = payload.subarray(12);
        onMessage({ type: MSG_FRAME, width, height, timestampUs, rgb });
      }
    }
  };
}
