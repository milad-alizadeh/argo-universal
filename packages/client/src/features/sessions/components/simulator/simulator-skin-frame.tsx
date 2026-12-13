import type { SimulatorSkin } from '@repo/contracts';
import { Image } from 'expo-image';
import type { ReactElement, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Size } from './simulator-types';

const wholePercent = 100;

const percent = (part: number, whole: number): `${number}%` =>
  `${(part / whole) * wholePercent}%`;

// The device's own chrome with the screen's contents in the hole it leaves. The screen's corners follow the chrome's.
export function SimulatorSkinFrame({
  skin,
  size,
  onSettled,
  children,
}: {
  skin: SimulatorSkin;
  // The chrome's drawn size, at the skin's own ratio.
  size: Size;
  onSettled: () => void;
  children: ReactNode;
}): ReactElement {
  const { screen } = skin;
  const { width } = size;

  return (
    <View style={size}>
      <Image
        key={skin.image}
        source={{ uri: skin.image }}
        contentFit="fill"
        style={StyleSheet.absoluteFill}
        accessible={false}
        onLoad={onSettled}
        onError={onSettled}
      />
      <View
        className="absolute overflow-hidden bg-scrim/90"
        style={{
          left: percent(screen.x, skin.width),
          top: percent(screen.y, skin.height),
          width: percent(screen.width, skin.width),
          height: percent(screen.height, skin.height),
          borderRadius: screen.cornerRadius * (width / skin.width),
        }}
      >
        {children}
      </View>
    </View>
  );
}
