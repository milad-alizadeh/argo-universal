import type { SimulatorPhase, SimulatorStatus } from '@repo/contracts';

type Phase = SimulatorPhase | null | undefined;

// Starting a device, or waiting at the Mac's cap to start one.
const opening = (phase: Phase): boolean =>
  phase?.kind === 'starting' || phase?.kind === 'waiting';

// A device begins to open, whoever opened it: an Agent's lease, Play or the person's own pick.
export const beganOpening = (previous: Phase, next: Phase): boolean =>
  opening(next) && !opening(previous);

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
