import { useCallback } from 'react';
import {
  type ConversationConnection,
  silentSpectrum,
  type SpectrumSource,
} from '../types/conversation-connection';

const noSpectrum = silentSpectrum();

// The band reads audio on each frame without rerendering its parent. A phone's connection gives the shared value its levels land in.
export function useSpectrum(
  connection: Pick<ConversationConnection, 'spectrum' | 'bands'> | null,
): SpectrumSource {
  const read = useCallback(
    () => connection?.spectrum?.() ?? noSpectrum,
    [connection],
  );

  return connection?.bands ?? read;
}
