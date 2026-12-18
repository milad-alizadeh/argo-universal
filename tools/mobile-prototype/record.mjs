import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';

const exec = promisify(execFile);

// Called only after the host-only screenshot preflight has passed.
export async function record(logs, action, out = '.local') {
  const window = logs.find((l) => /^surface \d+/.test(l))?.split(' ')[1];

  if (!window || !/^\d+$/.test(window)) throw new Error('No owned surface');
  const dir = fs.mkdtempSync('.local/movie-');
  const times = [];

  async function frame() {
    const index = times.length;
    times.push(performance.now());
    await exec('/usr/sbin/screencapture', [
      '-x',
      '-o',
      '-l',
      window,
      dir + '/' + index + '.png',
    ]);
  }

  await film(frame, action);
  encode(dir, times, out);
}

async function film(frame, action) {
  await frame();
  let done = false;

  const work = action().finally(() => {
    done = true;
  });

  await Promise.all([
    work,
    (async () => {
      while (!done) await frame();
    })(),
  ]);
  await frame();
}

function encode(dir, times, out) {
  fs.writeFileSync(
    dir + '/frames.txt',
    times
      .map(
        (t, i) =>
          "file '" +
          i +
          ".png'\nduration " +
          ((times[i + 1] ?? performance.now()) - t) / 1000,
      )
      .join('\n'),
  );
  fs.writeFileSync(out + '/paired-capture-ms.json', JSON.stringify(times));
  execFileSync('/opt/homebrew/bin/ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'concat',
    '-i',
    dir + '/frames.txt',
    '-fps_mode',
    'vfr',
    '-pix_fmt',
    'yuv420p',
    '-vf',
    'pad=ceil(iw/2)*2:ceil(ih/2)*2',
    out + '/paired.mp4',
  ]);
}

// Serialize capture requests with the agent's calls. The pipe has one reader.
export function surfaceRecording(out) {
  const dir = fs.mkdtempSync('.local/movie-');
  const times = [];

  return {
    async capture(call) {
      let previous;

      for (let i = 0; i < 20; i++) {
        const time = performance.now();
        const { file } = await call('screenshot');
        const pixels = fs.readFileSync(file);
        fs.writeFileSync(dir + '/' + times.length + '.png', pixels);
        times.push(time);

        if (previous?.equals(pixels)) return file;
        previous = pixels;
      }

      throw new Error('Surface did not stabilize');
    },
    finish() {
      encode(dir, times, out);
    },
  };
}
