import { useSuggestionModels } from '#features/agents';
import { useFollowUpSuggestionsPreference } from '#features/settings';
import type { ComposerDetailViewProps } from './composer-detail-view';
import { useAutoCompact } from './use-auto-compact';

// The Follow-up suggestions preference this Device keeps; each Installed Agent's suggestion model and Auto-compact, which the Server keeps.
export function useComposerSettings(): Omit<ComposerDetailViewProps, 'onBack'> {
  const preference = useFollowUpSuggestionsPreference();
  const models = useSuggestionModels();
  const autoCompact = useAutoCompact();

  return {
    followUpSuggestions: preference.enabled,
    onFollowUpSuggestionsChange: preference.choose,
    suggestionModels: models.agents,
    onSuggestionModelChange: models.choose,
    autoCompact: autoCompact.setting,
    onAutoCompactChange: autoCompact.choose,
  };
}
