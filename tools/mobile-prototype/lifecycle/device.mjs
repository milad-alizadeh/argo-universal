import {
  deviceModules,
  receiveBack,
  receiveMotion,
  receiveTransparency,
  receiveURL,
} from './bridge.mjs';

let dimensions;

let events;

let scaleChanges = 0;

export function installFontScale() {
  const { emitter, execute } = deviceModules();
  events = emitter;
  // The Compose window is a whole phone screen; the Mac's leaves out the system bars.
  const height = process.env.PROBE_COMPOSE === '1' ? 852 : 760;
  const window = { width: 393, height, scale: 2, fontScale: 1 };

  const modules = new Map([
    ['RCTDeviceEventEmitter', events],
    ['EventEmitter', execute('EventEmitter', new Map())],
    ['NativeDeviceInfo', { getConstants: () => ({ Dimensions: { window } }) }],
    [
      'invariant',
      (ok, message) => {
        if (!ok) throw new Error(message);
      },
    ],
  ]);

  dimensions = execute('Dimensions', modules);
  dimensions.addEventListener('change', () => scaleChanges++);

  return { DeviceEventEmitter: events, Dimensions: dimensions };
}

function receiveFontScale(value) {
  const before = scaleChanges;
  events.emit('argoFontScaleChange', value);
  const window = dimensions.get('window');
  const screen = dimensions.get('screen');

  if (window.fontScale !== value || screen.fontScale !== value)
    throw new Error('Argo did not apply the Activity font scale');
  const response = { window, screen, changes: scaleChanges - before };
  console.error('source Dimensions fontScale', value, response.changes);
  process.stdout.write(
    'fontScaleResult\t' + JSON.stringify(response) + '\nend\n',
  );
}

export function receiveLifecycle(line) {
  if (line.startsWith('hardwareBack ')) receiveBack(Number(line.slice(13)));
  else if (line.startsWith('fontScale '))
    receiveFontScale(Number(line.slice(10)));
  else if (line.startsWith('incomingURL ')) receiveURL(line);
  else if (line.startsWith('transparencyEvent '))
    void receiveTransparency(line);
  else if (line.startsWith('motionEvent ')) void receiveMotion(line);
  else return false;

  return true;
}
