import type { ConversationSettings } from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useConnectionState,
  useTRPC,
  type ServerMutation,
  type TRPC,
} from '#features/connection';
import { useVoicePreview } from '#features/conversation';
import type {
  ConversationDetailViewProps,
  ConversationSettingsLoad,
} from './conversation-detail-view-props';
import { controlsOf } from './conversation-settings-controls';
import { appLocale } from './voice-languages';

type Controls = Omit<
  ConversationDetailViewProps,
  'onBack' | 'devices' | 'onDevicesChange' | 'adjustsGain'
>;

interface SettingsQuery {
  data?: ConversationSettings;
  isError: boolean;
  refetch: () => void;
}

const settledState = (query: SettingsQuery): ConversationSettingsLoad =>
  query.data
    ? { status: 'loaded', settings: query.data }
    : { status: query.isError ? 'error' : 'loading' };

const loadState = (
  connected: boolean,
  query: SettingsQuery,
): ConversationSettingsLoad =>
  connected ? settledState(query) : { status: 'disconnected' };

type SettingsAnswer = { onSuccess: (settings: ConversationSettings) => void };

// What the Server answers to a change is the page's new state.
function useKeepAnswer(): SettingsAnswer {
  const trpc = useTRPC(),
    cache = useQueryClient();

  return {
    onSuccess: (settings) =>
      cache.setQueryData(
        trpc.conversation.getSettings.queryKey({ locale: appLocale() }),
        settings,
      ),
  };
}

// The changes the Server answers with the whole settings.
interface SettingsChanges {
  change: ServerMutation<TRPC['conversation']['setSettings']>;
  instructions: ServerMutation<TRPC['conversation']['setInstructions']>;
  options: ServerMutation<TRPC['conversation']['setOptions']>;
}

function useSettingsChanges(): SettingsChanges {
  const { conversation } = useTRPC();
  const keep = useKeepAnswer();

  return {
    change: useMutation(conversation.setSettings.mutationOptions(keep)),
    instructions: useMutation(
      conversation.setInstructions.mutationOptions(keep),
    ),
    options: useMutation(conversation.setOptions.mutationOptions(keep)),
  };
}

// The first failure of a settings change, said under the page.
const errorOf = (changes: SettingsChanges): string | undefined =>
  [changes.change, changes.instructions, changes.options].find(
    (mutation) => mutation.error !== null,
  )?.error?.message;

type Asked = Omit<Parameters<typeof controlsOf>[0], 'preview' | 'retry'>;

// What the page's controls ask of the Server; a voice is checked against the list for the App's language, the one the page shows.
const askedOf = (settings: SettingsChanges): Asked => ({
  change: (changed) =>
    settings.change.mutate({ ...changed, locale: appLocale() }),
  setInstructions: (text) =>
    settings.instructions.mutate({ instructions: text }),
  setConversationOptions: (changed) => settings.options.mutate(changed),
});

// What the page shows besides its controls: the settings, and a change in flight or failed.
const shownOf = (
  load: ReturnType<typeof loadState>,
  settings: SettingsChanges,
): Omit<Controls, keyof ReturnType<typeof controlsOf>> => ({
  voice: load,
  saving: settings.change.isPending,
  error: errorOf(settings),
});

// The voices are the ones the account lists for the App's language while the account's language is Auto-detect.
export function useConversationSettings(): Controls {
  const query = useQuery(
    useTRPC().conversation.getSettings.queryOptions({ locale: appLocale() }),
  );

  const settings = useSettingsChanges();
  const preview = useVoicePreview();
  const load = loadState(useConnectionState() === 'open', query);
  const retry = (): void => void query.refetch();

  return {
    ...shownOf(load, settings),
    ...controlsOf({ ...askedOf(settings), preview, retry }),
  };
}
