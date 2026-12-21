import { CapabilityRefusal } from '../access/capability-refusal';

/*
 * The one gate every browser sign-in passes: the browser opens where the Server runs, and the loopback callback can
 * only come back to that computer, so a paired Device is told to finish there rather than shown a browser that would
 * never answer (ADR-0065). A Plugin's sign-in and Argo's own MCP sign-in share it; neither is keyed to the other.
 */
const serverDeviceRefusal = 'OAuth must run on the Server Device';

// A reason a caller would have to read something to write is given as a thunk, so only a refusal pays for reading it.
export function serverDeviceOnly(
  serverDevice: boolean,
  reason: string | (() => string) = serverDeviceRefusal,
): void {
  if (serverDevice) return;

  throw new CapabilityRefusal(typeof reason === 'string' ? reason : reason());
}
