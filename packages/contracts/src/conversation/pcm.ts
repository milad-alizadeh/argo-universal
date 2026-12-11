import { z } from 'zod';

const pcm8k = 8000;

const pcm16k = 16000;

const pcm22k = 22050;

const pcm24k = 24000;

const pcm32k = 32000;

const pcm44k = 44100;

const pcm48k = 48000;

// Rates xAI documents for audio/pcm. Speech-to-speech, last updated 2026-12-08.
export const pcmSampleRates = [
  pcm8k,
  pcm16k,
  pcm22k,
  pcm24k,
  pcm32k,
  pcm44k,
  pcm48k,
] as const;

export type PcmSampleRate = (typeof pcmSampleRates)[number];

export const PcmSampleRate = z.union([
  z.literal(pcm8k),
  z.literal(pcm16k),
  z.literal(pcm22k),
  z.literal(pcm24k),
  z.literal(pcm32k),
  z.literal(pcm44k),
  z.literal(pcm48k),
]);

// The data channel in xAI's WebRTC voice guide. Ordered, PCM16 JSON both ways.
export const grokVoiceChannel = 'xai-voice';

export const pcmAppendType = 'input_audio_buffer.append';

export const pcmDeltaType = 'response.output_audio.delta';

export const pcmSpeechStartedType = 'input_audio_buffer.speech_started';

// The guide's server sends this once session.updated has confirmed the rate.
export const pcmReadyType = 'xai.ready';
