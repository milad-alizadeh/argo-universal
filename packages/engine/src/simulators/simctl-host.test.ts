import { expect, it } from 'vitest';
import { devicesOf } from './simctl-host';

it('lists the iPhones and iPads of iOS runtimes, booted or not, and nothing else', () => {
  const listing = {
    devices: {
      'com.apple.CoreSimulator.SimRuntime.iOS-27-2': [
        { udid: 'A', name: 'iPhone 17 Pro', state: 'Booted' },
        { udid: 'B', name: 'iPad Pro 13-inch', state: 'Shutdown' },
        { udid: 'C', name: 'iPhone 16', state: 'Shutdown', isAvailable: false },
        {
          udid: 'E',
          name: 'My test device',
          state: 'Shutdown',
          deviceTypeIdentifier:
            'com.apple.CoreSimulator.SimDeviceType.iPad-mini',
        },
      ],
      'com.apple.CoreSimulator.SimRuntime.tvOS-27-2': [
        { udid: 'D', name: 'Apple TV', state: 'Shutdown' },
      ],
    },
  };

  expect(devicesOf(listing)).toEqual([
    { udid: 'A', name: 'iPhone 17 Pro', family: 'iphone', booted: true },
    { udid: 'B', name: 'iPad Pro 13-inch', family: 'ipad', booted: false },
    { udid: 'E', name: 'My test device', family: 'ipad', booted: false },
  ]);
});
