import {
  NativeConversationDiagnostic,
  type AppDiagnostic,
} from '@repo/contracts';
import { z } from 'zod';

export function recordNativeDiagnostic(
  event: z.input<typeof NativeConversationDiagnostic>,
  record: (event: AppDiagnostic, at: number) => void,
): void {
  const parsed = NativeConversationDiagnostic.safeParse(event);

  if (!parsed.success) {
    console.error('Ignored an invalid native Conversation diagnostic');

    return;
  }

  const { kind, state, at } = parsed.data;
  record({ kind, state }, at);
}

const RtpReport = z.object({
  type: z.enum(['outbound-rtp', 'inbound-rtp']),
  kind: z.string().optional(),
  mediaType: z.string().optional(),
  packetsSent: z.number().int().nonnegative().optional(),
  packetsReceived: z.number().int().nonnegative().optional(),
});

export function countAudioPackets(
  reports: Iterable<z.input<typeof RtpReport>>,
): Extract<AppDiagnostic, { kind: 'rtp' }> | undefined {
  const counts = { kind: 'rtp' as const, sent: 0, received: 0 };
  let found = false;

  for (const value of reports) {
    const parsed = RtpReport.safeParse(value);

    if (!parsed.success || !isAudioRtp(parsed.data)) continue;
    const { type, packetsSent, packetsReceived } = parsed.data;
    counts.sent += type === 'outbound-rtp' ? (packetsSent ?? 0) : 0;
    counts.received += type === 'inbound-rtp' ? (packetsReceived ?? 0) : 0;
    found ||= packetsSent !== undefined || packetsReceived !== undefined;
  }

  return found ? counts : undefined;
}

function isAudioRtp({ kind, mediaType }: z.infer<typeof RtpReport>): boolean {
  return kind === 'audio' || mediaType === 'audio';
}
