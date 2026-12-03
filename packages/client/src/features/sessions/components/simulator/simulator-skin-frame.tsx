import type { SimulatorSkin } from '@repo/contracts';
import { Image } from 'expo-image';
import { useState, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

const wholePercent = 100;

const percent = (part: number, whole: number): `${number}%` =>
  `${(part / whole) * wholePercent}%`;

// The device's own chrome with the screen's contents in the hole it leaves. The screen's corners follow the chrome's.
export function SimulatorSkinFrame({
  skin,
  label,
  children,
}: {
  skin: SimulatorSkin;
  label: string;
  children: ReactNode;
}): ReactElement {
  const [width, setWidth] = useState(0);
  const { screen } = skin;

  return (
    <View
      className="max-h-full w-full max-w-xs"
      style={{ aspectRatio: skin.width / skin.height }}
      accessibilityLabel={label}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Image
        source={{ uri: skin.image }}
        contentFit="fill"
        style={StyleSheet.absoluteFill}
        accessible={false}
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
