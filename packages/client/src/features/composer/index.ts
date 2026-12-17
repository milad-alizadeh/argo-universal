export {
  Composer,
  type ComposerAttachment,
  type ComposerDraft,
  type ComposerProps,
  type ComposerConversation,
  type ComposerConversationMutes,
} from './components/composer/composer';

export { type ComposerConfigurationProps } from './components/composer-configuration/composer-configuration';

export { StartSessionIn } from './components/start-session-in/start-session-in';

export { useAttachmentDraft } from './hooks/use-attachment-draft';

export { handedFilesAt } from './hooks/pick-attachments';

export type {
  PickedAttachment,
  RequestedDraft,
} from './utils/attachment-draft';

export type { AttachmentError } from './utils/attachment-upload';

export { ComposerStack } from './components/composer-stack/composer-stack';

export { useFollowUpDismissal } from './stores/follow-up-dismissal';

export { sessionMessagePlaceholder } from './components/composer/composer-card';

export { conversationIsOpenHere } from './components/composer/composer-edge';

export { calloutCardClass } from './utils/callout-card';

export { compactNumber } from './utils/status';
