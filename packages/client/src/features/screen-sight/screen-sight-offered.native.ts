import { windowCapture } from './native-window-capture';

export const screenSightOffered = (): boolean => windowCapture !== null;
