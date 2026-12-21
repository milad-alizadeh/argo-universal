import { androidCamera } from './permissions/camera.mjs';

// Process-local Expo camera contract. No device access, frames or accepted pairing.
let state = 'undetermined';

const listeners = new Set();

const subscribe = (fn) => {
  listeners.add(fn);

  return () => listeners.delete(fn);
};

export function setCamera(value) {
  state = value;

  for (const notify of listeners) notify();
}

export function cameraBindings(React, frame, jsx) {
  if (process.env.PROBE_PERMISSION_SERVICE === '1')
    return androidCamera(React, frame, jsx);

  return {
    CameraView: 'Camera',
    useCameraPermissions() {
      const status = React.useSyncExternalStore(subscribe, () => state);

      const request = async () => {
        if (status === 'undetermined') setCamera('denied');

        return read();
      };

      return [read(), request, async () => read()];
    },
  };
}

const read = () => ({
  status: state,
  granted: state === 'granted',
  canAskAgain: state === 'undetermined',
});
