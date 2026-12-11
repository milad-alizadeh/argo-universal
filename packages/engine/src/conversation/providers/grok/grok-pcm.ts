import {
  pcmAppendType,
  pcmDeltaType,
  pcmReadyType,
  type PcmSampleRate,
} from '@repo/contracts';
import { z } from 'zod';

const audioPcm = 'audio/pcm';

type PcmFormat = { type: typeof audioPcm; rate: PcmSampleRate };

const pcmMessage = z.object({
  type: z.string().optional(),
  audio: z.unknown().optional(),
  delta: z.unknown().optional(),
});

// Safe below WebRTC SCTP's 262,144-byte max-message-size.
export const maxPcmChannelBytes = 65_536;

// 8 base64 chars = 6 raw bytes = 3 complete PCM16 samples, so every slice decodes cleanly with no split sample.
const pcmBase64Step = 8;

const deltaEnvelopeBytes = JSON.stringify({
  type: pcmDeltaType,
  delta: '',
}).length;

// Linear16 little-endian PCM at one rate on both sides. Transport is left unset, so it stays the documented json default.
export const pcmFormat = (rate: PcmSampleRate): PcmFormat => ({
  type: audioPcm,
  rate,
});

const typed = (
  message: string,
): { type?: string; audio?: unknown; delta?: unknown } | undefined => {
  try {
    const parsed = pcmMessage.safeParse(JSON.parse(message));

    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

// The original append text, so the base64 xAI receives is the base64 the App sent.
export const pcmAppendMessage = (message: string): string | undefined => {
  const parsed = typed(message);

  if (parsed?.type !== pcmAppendType || typeof parsed.audio !== 'string')
    return undefined;

  return message;
};

const pcmMessageType = (message: string): string | undefined =>
  typed(message)?.type;

export const isPcmDelta = (message: string): boolean =>
  pcmMessageType(message) === pcmDeltaType;

// Splits an oversized output_audio.delta into SCTP-safe frames on 8-char (6-byte / 3-sample) boundaries.
export const pcmDeltaChunks = (
  message: string,
  maxBytes = maxPcmChannelBytes,
): readonly string[] => {
  if (Buffer.byteLength(message, 'utf8') <= maxBytes) return [message];

  const parsed = typed(message);

  if (parsed?.type !== pcmDeltaType || typeof parsed.delta !== 'string')
    return [message];

  const step = Math.max(
    pcmBase64Step,
    Math.floor((maxBytes - deltaEnvelopeBytes) / pcmBase64Step) * pcmBase64Step,
  );

  const chunks: string[] = [];

  for (let offset = 0; offset < parsed.delta.length; offset += step) {
    chunks.push(
      JSON.stringify({
        type: pcmDeltaType,
        delta: parsed.delta.slice(offset, offset + step),
      }),
    );
  }

  return chunks.length > 0 ? chunks : [message];
};

// What the WebRTC guide sends on the data channel after session.updated, and not before.
export const pcmReadyMessage = JSON.stringify({
  type: pcmReadyType,
  message: 'XAI session configured, ready for audio input',
});
