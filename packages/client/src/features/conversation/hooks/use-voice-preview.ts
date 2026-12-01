import { useEffect } from 'react';
import { usePageConversationConnection } from '../stores/conversation-connection-context';

/*
 * Plays a voice's sample, as the person's account lists it, where the App carries audio, and nowhere else. It makes no
 * call and records nothing (ADR-0064). Picking another voice stops the one playing; leaving the page stops it too.
 */
export function useVoicePreview(): (previewUrl: string) => void {
  const connection = usePageConversationConnection();

  useEffect(() => (): void => connection?.endPreview(), [connection]);

  return (previewUrl) => connection?.playSample(previewUrl);
}
