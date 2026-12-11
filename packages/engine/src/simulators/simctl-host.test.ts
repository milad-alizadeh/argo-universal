import { expect, it } from 'vitest';
import { devicesOf, metroLocation } from './simctl-host';

it('lists the iPhones and iPads of iOS runtimes, booted or not, and nothing else', () => {
  const listing = {
    devicetypes: [
      {
        identifier: 'com.apple.CoreSimulator.SimDeviceType.iPad-mini',
        name: 'iPad mini',
      },
    ],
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
      'com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4': [
        { udid: 'F', name: 'iPhone Duo', state: 'Shutdown' },
      ],
      'com.apple.CoreSimulator.SimRuntime.tvOS-27-2': [
        { udid: 'D', name: 'Apple TV', state: 'Shutdown' },
      ],
    },
  };

  expect(devicesOf(listing)).toEqual([
    {
      udid: 'A',
      name: 'iPhone 17 Pro',
      family: 'iphone',
      booted: true,
      iosVersion: '27.2',
    },
    {
      udid: 'B',
      name: 'iPad Pro 13-inch',
      family: 'ipad',
      booted: false,
      iosVersion: '27.2',
    },
    {
      udid: 'E',
      name: 'My test device',
      modelName: 'iPad mini',
      family: 'ipad',
      booted: false,
      iosVersion: '27.2',
    },
    {
      udid: 'F',
      name: 'iPhone Duo',
      family: 'iphone',
      booted: false,
      iosVersion: '27.2',
    },
  ]);
});

it('gives a bare app the address of a Metro on this device, and nothing that is not a port', () => {
  expect(metroLocation(8097)).toBe('localhost:8097');

  for (const bad of [0, -1, 65_536, 80.5, Number.NaN])
    expect(() => metroLocation(bad)).toThrow(/port/u);
});
