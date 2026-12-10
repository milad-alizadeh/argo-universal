// The speech-to-speech guide's PCM16 scales: negative samples use 0x8000, positive use 0x7FFF, playback divides by 32768.
const pcmNegativeScale = 0x8000;

const pcmPositiveScale = 0x7fff;

const pcmDecodeScale = 32768;

const base64Chunk = 0x8000;

// Float32 to little-endian PCM16 base64, as the speech-to-speech guide writes it.
export function float32ToBase64Pcm16(samples: Float32Array): string {
  const pcm16 = new Int16Array(samples.length);

  for (const [index, value] of samples.entries()) {
    const sample = Math.max(-1, Math.min(1, value));

    pcm16[index] =
      sample < 0 ? sample * pcmNegativeScale : sample * pcmPositiveScale;
  }

  return bytesToBase64(new Uint8Array(pcm16.buffer));
}

// Base64 PCM16 back to float, divided by 32768, as that same guide plays it.
export function base64Pcm16ToFloat32(base64: string): Float32Array {
  const bytes = base64ToBytes(base64);

  const pcm16 = new Int16Array(
    bytes.buffer,
    bytes.byteOffset,
    Math.floor(bytes.byteLength / Int16Array.BYTES_PER_ELEMENT),
  );

  const samples = new Float32Array(pcm16.length);

  for (const [index, value] of pcm16.entries())
    samples[index] = value / pcmDecodeScale;

  return samples;
}

const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = '';

  for (let index = 0; index < bytes.length; index += base64Chunk) {
    const slice = bytes.subarray(index, index + base64Chunk);

    binary += String.fromCharCode(...slice);
  }

  return btoa(binary);
};

const base64ToBytes = (base64: string): Uint8Array => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (const [index, character] of [...binary].entries())
    bytes[index] = character.charCodeAt(0);

  return bytes;
};
