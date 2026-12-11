import { AppState } from 'react-native';
import { pauseBackgroundCacheDrawsOn } from './background-cache-draws-gate';

export const pauseBackgroundCacheDraws = (): (() => void) =>
  pauseBackgroundCacheDrawsOn(AppState);
