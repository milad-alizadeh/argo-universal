import { Platform } from 'react-native';

export const usesPhoneComposer = (wide: boolean): boolean =>
  !wide && Platform.OS === 'ios' && !Platform.isPad;
