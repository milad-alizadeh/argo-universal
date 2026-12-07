import type { SimulatorFrame } from '@repo/contracts';
import { avcCodecOf } from './h264-codec';

const bytesOf = (data: string): Uint8Array =>
  Uint8Array.from(atob(data), (char) => char.charCodeAt(0));

/*
 * A phone has no native H264 decoder module (ADR-0070), but its web view has WebCodecs. The page decodes into a canvas, as the
 * web screen does; the app sends each frame in with `frameScript` and reads touches itself, so the page takes none.
 */
export const decoderPage = (): string => `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{width:100%;height:100%;display:block}</style>
</head><body><canvas id="screen"></canvas><script>
const canvas = document.getElementById('screen');
const context = canvas.getContext('2d');
const bytesOf = (data) => Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
let decoder;
let stamp = 0;
let size = { width: 0, height: 0 };
function start(codec) {
  decoder = new VideoDecoder({
    output: (picture) => {
      canvas.width = size.width;
      canvas.height = size.height;
      context.drawImage(picture, 0, 0, size.width, size.height);
      picture.close();
    },
    error: () => { decoder = undefined; },
  });
  decoder.configure({ codec, avc: { format: 'annexb' } });
}
window.push = ({ codec, keyframe, data, width, height }) => {
  size = { width, height };
  if (codec && (!decoder || decoder.state !== 'configured')) start(codec);
  if (!decoder || decoder.state !== 'configured') return;
  stamp += 1;
  decoder.decode(new EncodedVideoChunk({ type: keyframe ? 'key' : 'delta', timestamp: stamp, data: bytesOf(data) }));
};
</script></body></html>`;

// The script that gives the page one frame. The codec is read here, from the keyframe's parameter sets.
export function frameScript(frame: SimulatorFrame): string {
  const codec = frame.keyframe ? avcCodecOf(bytesOf(frame.data)) : undefined;

  return `window.push(${JSON.stringify({ ...frame, codec })});true;`;
}
