import { z } from 'zod';
import {
  SimulatorInputResult,
  SimulatorPlayParams,
  SimulatorSelectParams,
  SimulatorSessionParams,
  SimulatorShutdownParams,
  SimulatorStatus,
  SimulatorSwipeParams,
  SimulatorTapParams,
} from '../simulators/simulator';
import type { OperationDefinition } from './index';

const deviceWords = ['ios', 'iphone', 'ipad', 'device', 'app'];

const personOnly = 'person-only';

const done = z.strictObject({});

export const simulatorOperations = {
  'simulator.select': {
    id: 'simulator.select',
    label: 'Open Simulator device',
    icon: 'phone',
    description:
      'Open a device in the Session’s Simulator, booting it if it is off. The previous device keeps running.',
    params: SimulatorSelectParams,
    result: done,
    tier: 'act',
    policy: personOnly,
    keywords: [...deviceWords, 'boot', 'switch'],
  },
  'simulator.play': {
    id: 'simulator.play',
    label: 'Play app in Simulator',
    icon: 'play',
    description:
      'Start or reuse the Checkout’s Metro Run and open the app on a device. A development build that still fits the app’s native inputs is reused; a native change builds again. The device and a Run of another Checkout are never touched.',
    params: SimulatorPlayParams,
    result: done,
    tier: 'act',
    policy: 'allow',
    keywords: [...deviceWords, 'run', 'start', 'metro', 'expo', 'launch'],
  },
  'simulator.rebuildNative': {
    id: 'simulator.rebuildNative',
    label: 'Rebuild native app',
    icon: 'retry',
    description:
      'Build the app’s native development build again on the open device, even when the cached one fits, then open it on this Checkout’s Metro.',
    params: SimulatorSessionParams,
    result: done,
    tier: 'act',
    policy: 'allow',
    keywords: [...deviceWords, 'build', 'native', 'xcode', 'prebuild'],
  },
  'simulator.shutdown': {
    id: 'simulator.shutdown',
    label: 'Shut down Simulator device',
    icon: 'power',
    description:
      'Shut a device down. This is not a Run’s Stop: the Checkout’s Runs keep going.',
    params: SimulatorShutdownParams,
    result: done,
    tier: 'act',
    policy: personOnly,
    keywords: [...deviceWords, 'power', 'off'],
  },
  'simulator.takeControl': {
    id: 'simulator.takeControl',
    label: 'Take control of Simulator',
    icon: 'hand',
    description:
      'Take the Simulator’s input from the Agent. The Agent’s taps are refused until a person hands back.',
    params: SimulatorSessionParams,
    result: done,
    tier: 'act',
    policy: personOnly,
    keywords: [...deviceWords, 'input', 'driving'],
  },
  'simulator.handBack': {
    id: 'simulator.handBack',
    label: 'Hand Simulator back to Agent',
    icon: 'hand',
    description: 'Give the Simulator’s input back to the Agent.',
    params: SimulatorSessionParams,
    result: done,
    tier: 'act',
    policy: personOnly,
    keywords: [...deviceWords, 'input', 'driving'],
  },
  'simulator.status': {
    id: 'simulator.status',
    label: 'Read Simulator',
    icon: 'phone',
    description:
      'Read the Simulator the Session’s Checkout shows: its devices, the one open, what it is doing, and who holds input.',
    params: SimulatorSessionParams,
    result: SimulatorStatus,
    tier: 'read',
    policy: 'allow',
    keywords: [...deviceWords, 'simulator', 'preview'],
  },
  'simulator.tap': {
    id: 'simulator.tap',
    label: 'Tap Simulator',
    icon: 'phone',
    description:
      'Tap the Simulator’s screen at a point given as fractions of its width and height. Refused while a person holds input until they hand it back.',
    params: SimulatorTapParams,
    result: SimulatorInputResult,
    tier: 'act',
    policy: 'allow',
    keywords: [...deviceWords, 'press', 'touch', 'click'],
  },
  'simulator.swipe': {
    id: 'simulator.swipe',
    label: 'Swipe Simulator',
    icon: 'phone',
    description:
      'Swipe the Simulator’s screen between two points given as fractions of its width and height. Refused while a person holds input until they hand it back.',
    params: SimulatorSwipeParams,
    result: SimulatorInputResult,
    tier: 'act',
    policy: 'allow',
    keywords: [...deviceWords, 'scroll', 'drag', 'gesture'],
  },
} as const satisfies Record<string, OperationDefinition>;
