import type { SimulatorStatus } from '@repo/contracts';

export interface SimulatorReadiness {
  frameDevice: string | null;
  inputReady: boolean;
  autoOpenReady: boolean;
}

// What the viewer may do, from the status the Server is serving now and the one the App kept between visits.
export function readinessOf(
  served: SimulatorStatus | undefined,
  kept: SimulatorStatus | undefined,
): SimulatorReadiness {
  // Play can change the phase while the current device still sends frames.
  const frameDevice =
    served &&
    (served.streaming ?? served.phase?.kind === 'live') &&
    served.selected === kept?.selected
      ? served.selected
      : null;

  return {
    frameDevice,
    // A kept empty status does not say that the Server still needs to open a device.
    autoOpenReady:
      served?.available === true &&
      served.phase === null &&
      served.selected === null,
    // The Server takes input whenever it streams the device, as while an app opens or Metro is stopped.
    inputReady: frameDevice !== null && served?.control === kept?.control,
  };
}
