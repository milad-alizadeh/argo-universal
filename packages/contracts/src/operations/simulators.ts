import {
  SimulatorInputResult,
  SimulatorSessionParams,
  SimulatorStatus,
  SimulatorSwipeParams,
  SimulatorTapParams,
} from '../simulators/simulator';
import type { OperationDefinition } from './index';

const deviceWords = ['ios', 'iphone', 'ipad', 'device', 'app'];

export const simulatorOperations = {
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
