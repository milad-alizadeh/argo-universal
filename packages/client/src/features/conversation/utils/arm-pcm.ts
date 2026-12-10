import type { ConversationConnection } from '../types/conversation-connection';

// Arms PCM before creating an offer only on platforms with Web Audio, without probing getSettings when the provider is already known.
export async function armPcmIfNeeded(
  connection: Pick<ConversationConnection, 'armPcm'>,
  cachedProvider: string | null | undefined,
  readProvider: () => Promise<string | null>,
): Promise<void> {
  if (!connection.armPcm) return;

  const provider =
    cachedProvider === undefined ? await readProvider() : cachedProvider;

  if (provider === 'grok') connection.armPcm();
}
