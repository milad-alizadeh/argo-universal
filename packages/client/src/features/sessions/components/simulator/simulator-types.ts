import type {
  RunStatusResult,
  SimulatorBackend,
  SimulatorSkin,
  SimulatorStatus,
} from '@repo/contracts';
import type { ReactNode } from 'react';

// What the view knows about the device's Xcode chrome: loading while the Server renders it, ready with the skin, or none when unavailable.
export type SimulatorSkinState =
  | { kind: 'loading' }
  | { kind: 'ready'; skin: SimulatorSkin }
  | { kind: 'none' };

// What a Session's Simulator view draws and does. The live video surface is a slot, so a story draws a still screen in its place.
export interface SessionSimulator {
  status: SimulatorStatus;
  metroRun?: {
    status: RunStatusResult['configurations'][number]['status'];
    onStart: () => void;
  };
  // Reopens the device this Checkout leases. Called when the view shows with none open.
  onOpen: () => void;
  // Leases a device and opens it: the person's Start, and Try again after a lease was refused.
  onStart: () => void;
  // Opens a device. The same call is Try again after a failure.
  onSelect: (udid: string) => void;
  // Starts or reuses the Checkout's Metro Run and opens the app on the open device. The same call is Try again after a failure.
  onPlay: (runName?: string) => void;
  // Shuts a device down. It is never a Run's Stop.
  onShutdown: (udid: string) => void;
  onTakeControl: () => void;
  onHandBack: () => void;
  // Moves the Checkout to another Simulator Backend. The device open on the old one is given back.
  onUseBackend?: (backend: SimulatorBackend) => void;
  // Types on the open device's keyboard. A newline is Return and a backspace is Delete.
  onType: (text: string) => void;
  // Presses the open device's Home button, which leaves the app for the Home Screen.
  onHome: () => void;
  // Focuses the failed Run's existing Terminal.
  onOpenTerminal: (runName: string) => void;
  // Shows the Simulator where the App opens it: its Inspector tab, or a phone's own Simulator view. The page supplies it.
  onShow?: () => void;
  // Asks the same device again while the link is down.
  onReconnect: () => void;
  // Builds the native app again, even when the cached build fits. Only a development build has one.
  onRebuildNative?: () => void;
  // The open device's own chrome, from the Server's Xcode. Omitted draws the borderless screen.
  skin?: SimulatorSkinState;
  // The live video of the open device, which takes the person's touches.
  renderScreen: () => ReactNode;
}

// A drawn box: the space the pane gives the device, or the device drawn in it.
export interface Size {
  width: number;
  height: number;
}
