import { useDerivedValue } from '@repo/kit/animated-hooks';
import {
  Undertone,
  type UndertoneLevel,
} from '@repo/kit/primitives/status/undertone';
import type * as React from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { useContentWide } from '#lib/product/content-layout';
import type {
  SpectrumSource,
  VoiceBands,
  VoiceSpectrum,
} from '../../types/conversation-connection';
import type { EdgeCall } from '../conversation-band/band-state';
import { type LitVoice, undertoneLookOf } from './undertone-look';

export interface ConversationUndertoneProps {
  call: EdgeCall;
  // The call's sound: a page's function, or the shared value a phone's levels land in. With none the light stays a trace.
  spectrum?: SpectrumSource;
}

const sides = { user: 'input', agent: 'output' } as const satisfies Record<
  LitVoice,
  keyof VoiceSpectrum
>;

// A voice is as loud as its loudest band.
const loudest = (bands: Float32Array): number => {
  let level = 0;

  for (const band of bands) level = Math.max(level, band);

  return level;
};

const nothing: VoiceBands = { user: [], agent: [] };

// A phone's level for one voice, read on the UI thread where native code writes it.
function usePhoneLevel(
  bands: SharedValue<VoiceBands> | undefined,
  voice: LitVoice | undefined,
): SharedValue<number> {
  return useDerivedValue(
    () => (voice ? ((bands?.get() ?? nothing)[voice][0] ?? 0) : 0),
    [bands, voice],
  );
}

function useLevel(
  spectrum: SpectrumSource | undefined,
  voice: LitVoice | undefined,
): UndertoneLevel | undefined {
  const read = typeof spectrum === 'function' ? spectrum : undefined;
  const bands = typeof spectrum === 'function' ? undefined : spectrum;
  const phone = usePhoneLevel(bands, voice);

  if (!voice || !spectrum) return undefined;

  return read ? (): number => loudest(read()[sides[voice]]) : phone;
}

// The light under the Composer while a call runs here: who speaks, by colour and by side, and how loudly.
export function ConversationUndertone({
  call,
  spectrum,
}: ConversationUndertoneProps): React.JSX.Element {
  const look = undertoneLookOf(call);

  return (
    <Undertone
      light={look.light}
      level={useLevel(spectrum, look.voice)}
      wide={useContentWide()}
      accessibilityLabel={look.label}
    />
  );
}
