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
});

// Linear16 little-endian PCM at one rate on both sides. Transport is left unset, so it stays the documented json default.
export const pcmFormat = (rate: PcmSampleRate): PcmFormat => ({
  type: audioPcm,
  rate,
});

const typed = (
  message: string,
): { type?: string; audio?: unknown } | undefined => {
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

export const pcmMessageType = (message: string): string | undefined =>
  typed(message)?.type;

export const isPcmDelta = (message: string): boolean =>
  pcmMessageType(message) === pcmDeltaType;

// What the WebRTC guide sends on the data channel after session.updated, and not before.
export const pcmReadyMessage = JSON.stringify({
  type: pcmReadyType,
  message: 'XAI session configured, ready for audio input',
});
