import { Text } from '@repo/kit/primitives/content/text';
import type { ReactElement } from 'react';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { conversationAnnouncement, type EdgeCall } from './edge-status';

export function ConversationAnnouncer({
  status,
  trouble,
  microphoneMuted,
}: EdgeCall): ReactElement | null {
  const previous = useRef<EdgeCall | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const next = { status, trouble, microphoneMuted };
    const message = conversationAnnouncement(previous.current, next);

    if (!message) return;

    if (Platform.OS !== 'web') {
      previous.current = next;
      AccessibilityInfo.announceForAccessibility(message);

      return;
    }

    const frame = requestAnimationFrame(() => {
      previous.current = next;
      setAnnouncement(message);
    });

    return (): void => cancelAnimationFrame(frame);
  }, [status, trouble, microphoneMuted]);

  return announcement ? <Text role="secondary">{announcement}</Text> : null;
}
