import { Platform } from 'react-native';
import { useContentWide } from '#lib/product/content-layout';
import { withEdge } from '../components/conversation-band/conversation-band-slot';
import { withRim } from '../components/conversation-rim/conversation-rim-slot';
import type { DrawEdge } from '../utils/session-conversation-page';

// A phone draws a call as a light round the Composer's edge; a wide window, and the web at any width, keep the band.
export function useDrawEdge(): DrawEdge {
  const wide = useContentWide();

  return Platform.OS === 'web' || wide ? withEdge : withRim;
}
