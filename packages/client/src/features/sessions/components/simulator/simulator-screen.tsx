import type { ReactElement } from 'react';
import { View } from 'react-native';
import type { SimulatorScreenProps } from './simulator-screen-props';

/*
 * The phone's live picture. Decoding H264 on iOS and Android needs a native video decoder module that does not exist yet
 * (ADR-0070), so a phone shows the dark device until it does.
 */
export function SimulatorScreen(_props: SimulatorScreenProps): ReactElement {
  return <View className="flex-1 bg-neutral-900" />;
}
