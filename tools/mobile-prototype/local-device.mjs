import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function isolatedRun() {
  const local = path.resolve(import.meta.dirname, '.local');

  const marker =
    process.env.PROBE_APPEARANCE_RUN === '1'
      ? 'appearance-server-path'
      : 'server-path';
  const home = fs.realpathSync(
    fs.readFileSync(path.join(local, marker), 'utf8').trim(),
  );

  if (
    path.dirname(home) !== local ||
    !path.basename(home).startsWith('server.')
  )
    throw new Error('Not a private Run');

  const { pid, port } = JSON.parse(
    fs.readFileSync(path.join(home, 'server.json')),
  );

  if (port !== Number(fs.readFileSync(path.join(home, 'port'))))
    throw new Error('Run port changed');
  process.kill(pid, 0);

  return { port, home };
}

function phoneDirectory(home) {
  const trial = process.env.PROBE_PHONE;

  if (trial && !/^focus-[a-f0-9-]{36}$/.test(trial))
    throw new Error('Invalid test device');

  return process.env.PROBE_FIRST_SCREEN === '1'
    ? fs.mkdtempSync(path.join(home, 'unpaired-'))
    : path.join(home, trial || 'local-phone');
}

export function device(net) {
  const { home, port } = isolatedRun();

  const dir = phoneDirectory(home);

  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const secret = path.join(dir, 'device.key');

  if (!fs.existsSync(secret))
    fs.writeFileSync(secret, randomBytes(32), { flag: 'wx', mode: 0o600 });

  const key = net.keypairFromPrivateKey(
    new Uint8Array(fs.readFileSync(secret)),
  );

  const carrier = net.webSocketCarrierWith(
    (url, headers) => new WebSocket(url, { headers }),
  );

  Object.assign(net.appChannelPlatform, {
    openSocket(address, headers) {
      if (address.host !== '127.0.0.1' || address.port !== port)
        throw new Error('Outside the isolated Run');

      return carrier(address, headers);
    },
    randomBytes: (n) => new Uint8Array(randomBytes(n)),
    claim: () => ({
      name: process.env.PROBE_CLAIM || 'Argo Local Test',
      platform:
        process.env.PROBE_ARGO_ACTIVITY === '1' &&
        process.env.PROBE_ANDROID_REGISTRATION === '1'
          ? 'android'
          : 'ios',
    }),
    deviceKey: async () => key,
  });

  return localStorageFor(dir);
}

function localStorageFor(dir) {
  const trial = process.env.PROBE_APPEARANCE;

  if (trial && !/^appearance-[0-9a-f]{32}$/.test(trial))
    throw new Error('Invalid private theme trial');

  const file = (key) =>
    path.join(
      dir,
      encodeURIComponent(key === 'theme-choice' && trial ? trial : key) +
        '.json',
    );

  return {
    async getItem(key) {
      return fs.existsSync(file(key))
        ? fs.readFileSync(file(key), 'utf8')
        : null;
    },
    async setItem(key, value) {
      fs.writeFileSync(file(key), value, { mode: 0o600 });
      console.error('source persisted', key);
    },
  };
}
