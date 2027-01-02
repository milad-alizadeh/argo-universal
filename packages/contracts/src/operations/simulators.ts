import { z } from 'zod';
import {
  SimulatorBackendParams,
  SimulatorInputResult,
  SimulatorLease,
  SimulatorPlayParams,
  SimulatorSelectParams,
  SimulatorSessionParams,
  SimulatorShutdownParams,
  SimulatorStatus,
  SimulatorSwipeParams,
  SimulatorTapParams,
  SimulatorTouchParams,
  SimulatorTypeParams,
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
      'Open the app on the Checkout’s Metro Run. Reuse the native build if it still matches.',
    params: SimulatorPlayParams,
    result: done,
    tier: 'act',
    policy: 'allow',
    keywords: [...deviceWords, 'metro', 'expo', 'launch'],
  },
  'simulator.rebuildNative': {
    id: 'simulator.rebuildNative',
    label: 'Rebuild native app',
    icon: 'retry',
    description:
      'Build the native development build again on the open device, then open it on this Checkout’s Metro.',
    params: SimulatorSessionParams,
    result: done,
    tier: 'act',
    policy: personOnly,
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
  'simulator.useBackend': {
    id: 'simulator.useBackend',
    label: 'Choose Simulator backend',
    icon: 'phone',
    description:
      'Run the Checkout’s Simulator on Apple’s Simulator or on Peach. The device open on the other one is given back first.',
    params: SimulatorBackendParams,
    result: done,
    tier: 'act',
    policy: personOnly,
    keywords: [...deviceWords, 'peach', 'apple', 'backend', 'switch'],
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
  'simulator.lease': {
    id: 'simulator.lease',
    label: 'Lease Simulator device',
    icon: 'phone',
    description:
      'Leased Simulator UDID. Use it for simctl, xcodebuild or recording instead of creating a device. Lease again before each use: archive, the app Run stopping or two idle hours end it. A Checkout on Peach gets `peach` too; follow its `howToUse`.',
    params: SimulatorSessionParams,
    result: SimulatorLease,
    tier: 'act',
    policy: 'allow',
    keywords: [...deviceWords, 'simulator', 'udid', 'simctl', 'qa', 'lease'],
  },
  'simulator.status': {
    id: 'simulator.status',
    label: 'Read Simulator',
    icon: 'phone',
    description:
      'List iOS devices and read the open device’s phase and input holder.',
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
      'Tap at fractional screen coordinates. Requires Agent control.',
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
      'Swipe between fractional screen coordinates. Requires Agent control.',
    params: SimulatorSwipeParams,
    result: SimulatorInputResult,
    tier: 'act',
    policy: 'allow',
    keywords: [...deviceWords, 'scroll', 'drag', 'gesture'],
  },
  'simulator.touch': {
    id: 'simulator.touch',
    label: 'Touch Simulator',
    icon: 'phone',
    description:
      'Move the person’s finger live at fractional screen coordinates: down, then any moves, then up, each sent as it happens. Agents tap and swipe instead.',
    params: SimulatorTouchParams,
    result: SimulatorInputResult,
    tier: 'act',
    policy: personOnly,
    keywords: [...deviceWords, 'drag', 'scroll', 'hold', 'long press', 'touch'],
  },
  'simulator.type': {
    id: 'simulator.type',
    label: 'Type into Simulator',
    icon: 'phone',
    description: 'Type on the device’s keyboard. Requires Agent control.',
    params: SimulatorTypeParams,
    result: SimulatorInputResult,
    tier: 'act',
    policy: 'allow',
    keywords: [...deviceWords, 'keyboard', 'input', 'text', 'enter'],
  },
  'simulator.home': {
    id: 'simulator.home',
    label: 'Press Home on Simulator',
    icon: 'home',
    description:
      'Press the device’s Home button, leaving the open app for the Home Screen. Requires Agent control.',
    params: SimulatorSessionParams,
    result: SimulatorInputResult,
    tier: 'act',
    policy: 'allow',
    keywords: [
      ...deviceWords,
      'home',
      'button',
      'exit',
      'leave',
      'springboard',
    ],
  },
} as const satisfies Record<string, OperationDefinition>;
