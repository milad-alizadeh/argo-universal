import { expect, it } from 'vitest';
import appJson from '../../app.json';

it('enables native Picture in Picture in Expo Video', () => {
  expect(appJson.expo.plugins).toContainEqual([
    'expo-video',
    { supportsPictureInPicture: true },
  ]);
});
