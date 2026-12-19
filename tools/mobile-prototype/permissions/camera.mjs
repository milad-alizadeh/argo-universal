import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import readline from 'node:readline';

const compiled = createRequire(import.meta.url);

let service, refresh, permission, prompt;

function execute(file, dependencies) {
  const mod = { exports: {} };

  function load(id) {
    if (!Object.hasOwn(dependencies, id))
      throw new Error('Unhandled camera import ' + id);

    return dependencies[id];
  }

  console.error('source permission module', file);
  compiled('../.local/permissions/' + file + '.cjs')(mod, mod.exports, load);

  return mod.exports;
}

function cameraModule({ React, manager, jsx }) {
  const expo = execute('PermissionsHook.ts', { react: React });

  expo.requireNativeModule = (id) => {
    if (id !== 'ExpoCamera') throw new Error('Unexpected native module ' + id);

    return manager;
  };

  expo.Platform = { OS: 'ios' };
  expo.requireNativeView = (id) => {
    if (id !== 'ExpoCamera') throw new Error('Unexpected camera view');

    return 'Camera';
  };

  const native = execute('ExpoCameraManager.ts', { expo });

  return execute('index.ts', {
    expo,
    './ExpoCameraManager': native,
    './CameraView': cameraView({ React, expo, native, jsx }),
    './Camera.types': {},
    './PictureRef': {},
  });
}

let delivered = 0;

let failed = false;

function cameraView({ React, expo, native, jsx }) {
  const props = execute('props.ts', { expo, '../ExpoCameraManager': native });

  return execute('CameraView.tsx', {
    react: React,
    'react/jsx-runtime': jsx,
    expo,
    './ExpoCamera': execute('ExpoCamera.ts', { expo }),
    './ExpoCameraManager': native,
    './utils/props': props,
  });
}

function observeView(React, View) {
  return function ObservedCamera(props) {
    return React.createElement(View, {
      ...props,
      onBarcodeScanned(event) {
        delivered++;
        console.error('source scanner callback', delivered);
        props.onBarcodeScanned(event);
      },
    });
  };
}

export function deliverCameraEvent(camera, line) {
  const scan = line.startsWith('fixture scan ');

  const event = scan
    ? JSON.parse(line.slice('fixture scan '.length))
    : { message: 'fixture-unavailable' };

  const native = process.env.PROBE_PERMISSION_SERVICE === '1';
  const before = delivered;

  if (scan) camera.onBarcodeScanned(native ? { nativeEvent: event } : event);
  else if (line === 'fixture failed') {
    failed = native;
    camera.onMountError(native ? { nativeEvent: event } : event);
  }

  if (native && scan && before === delivered) {
    console.error('source scanner suppressed', delivered);
    process.stdout.write('suppressed\nend\n');
  }
}

function decode(line) {
  const [kind, status, granted, again, expires] = line.split(' ');

  if (kind !== 'result' || expires !== 'never')
    throw new Error('Invalid Expo permission response');

  console.error('source permission', line);

  return {
    status,
    granted: granted === 'true',
    canAskAgain: again === 'true',
    expires,
  };
}

async function receive() {
  const { value, done } = await service.lines.next();

  if (done) throw new Error('Permission service stopped');

  return value;
}

function send(command) {
  service.child.stdin.write(command + '\n');
}

function manager(redraw) {
  return {
    async getCameraPermissionsAsync() {
      send('get');

      return decode(await receive());
    },
    async requestCameraPermissionsAsync() {
      send('request');

      if ((await receive()) !== 'prompt')
        throw new Error('Missing permission request');
      prompt = true;
      redraw();
      const line = await receive();
      prompt = false;

      return decode(line);
    },
  };
}

export function androidCamera(React, redraw, jsx) {
  const child = spawn('/bin/bash', ['permissions/run.sh'], {
    stdio: ['pipe', 'pipe', 'inherit'],
  });

  service = {
    child,
    lines: readline
      .createInterface({ input: child.stdout })
      [Symbol.asyncIterator](),
  };

  const camera = cameraModule({
    React,
    jsx,
    manager: manager(redraw),
  });

  return {
    CameraView: observeView(React, camera.CameraView),
    useCameraPermissions() {
      const result = camera.useCameraPermissions();
      [permission, , refresh] = result;

      return result;
    },
  };
}

export function appendPermission(lines) {
  if (!permission) return;
  const preview = lines.find((row) => row[0] === 'camera');

  if (!preview) failed = false;
  else if (failed) preview.splice(0, preview.length, 'cameraError', 'mount');

  const state = prompt ? 'prompt' : permission.status;

  if (lines.some((row) => row[0] === 'message'))
    lines.push(['permission', state, String(permission.canAskAgain)]);
}

export async function answerCamera(command) {
  if (command === 'revoke' && permission?.granted && !prompt) {
    send(command);

    if ((await receive()) !== 'revoked') throw new Error('Revoke failed');

    return refresh();
  }

  if (!prompt || !['grant', 'deny', 'block'].includes(command))
    throw new Error('Expected a pending camera decision');
  send(command);
}
