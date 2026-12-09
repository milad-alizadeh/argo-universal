import type { ConversationProvider } from '../provider';

/*
 * Every Conversation provider a Server has, in the order Settings lists them; the first is the default (ADR-0064).
 * Nothing outside a provider's own module names a vendor: the rest of the Engine finds one by the id the person chose.
 */
export interface ConversationProviders {
  readonly all: readonly ConversationProvider[];
  // Whether the Server has a provider with this id.
  has: (id: string) => boolean;
  // The provider the next call speaks through: the chosen one while the Server has it, otherwise the default; null when it has none.
  chosen: (id: string | null) => ConversationProvider | null;
}

export function conversationProvidersOf(
  all: readonly ConversationProvider[],
): ConversationProviders {
  const find = (id: string | null): ConversationProvider | undefined =>
    all.find((provider) => provider.id === id);

  return {
    all,
    has: (id) => find(id) !== undefined,
    chosen: (id) => find(id) ?? all[0] ?? null,
  };
}

// The providers of a Server given one provider, or none.
export const providersOf = (
  provider: ConversationProvider | null,
): ConversationProviders => conversationProvidersOf(provider ? [provider] : []);
