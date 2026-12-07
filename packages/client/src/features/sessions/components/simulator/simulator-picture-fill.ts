import { createContext } from 'react';

/*
 * How the live picture takes its room. `contain` fits the whole device, centred, as a wide window's frame does; `width`
 * fills the room's width from its top, as the phone's Simulator sheet does, and leaves any foot the room is too short
 * for below its edge, where the controls float over it (Milad, 2026-12-07).
 */
export type SimulatorPictureFill = 'contain' | 'width';

export const SimulatorPictureFillContext =
  createContext<SimulatorPictureFill>('contain');
