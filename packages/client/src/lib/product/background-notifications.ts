import { AppState } from 'react-native';
import { pauseBackgroundNotificationsOn } from './background-notifications-gate';

export const pauseBackgroundNotifications = (): (() => void) =>
  pauseBackgroundNotificationsOn(AppState);
