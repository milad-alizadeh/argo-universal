export { PlaceholderDetailView } from './components/placeholder-detail-view/placeholder-detail-view';

export { useProjects } from './hooks/use-projects';

export { useFollowUpSuggestionsPreference } from './stores/follow-up-suggestions';

export { type ProjectSource, useAddProject } from './hooks/use-add-project';

export { homePath } from './utils/home-path';

export {
  useRestoredThemeChoice,
  useThemeChoice,
} from './hooks/use-theme-choice';

export { type ThemeChoice, themeChoices } from './stores/theme-choice';

export { textSizes, defaultTextSize } from './stores/text-size';

export { useTextSizeChoice, useTextSizeKeys } from './hooks/use-text-size';

export {
  slotChoicesQuery,
  type SlotChoices,
  useSlotChoices,
  useSlotChoosers,
} from './stores/slot-choices';

export {
  slotVisibility,
  type SlotVisibility,
  useSlotVisibility,
} from './stores/slot-visibility';

export { SettingsLoading } from './components/settings-loading/settings-loading';

export { PairDeviceSheet } from './components/pair-device/pair-device-sheet';

export { pairingOffered } from './utils/pairing-offered';

export { usePairDevice } from './hooks/use-pair-device';

export { platformIcon, platformName } from './utils/platform-name';

export { useTextDraft, type Draft } from './hooks/use-text-draft';

export {
  newLinePlaceholder,
  useEnvironmentSection,
} from './components/environment-section';

export {
  type RemovableProject,
  type RemoveProject,
  useRemoveProject,
} from './hooks/use-remove-project';

export {
  RemoveProjectAlert,
  type RemoveProjectAlertProps,
  removeProjectCopy,
} from './components/remove-project/remove-project-alert';
