import { attachmentLimitMebibytes } from '@repo/contracts';
import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { Platform, View } from 'react-native';
import { filledClass, useSessionFill } from '#lib/product/session-fill';
import { QueueEditorsProvider } from '../prompt-queue/queue-editors';
import {
  queueCommand,
  useQueueComposer,
} from '../prompt-queue/use-queue-composer';
import { ComposerControls } from './composer-card';
import { oversizedAttachments, sendButtonState } from './composer-conditions';
import { conversationIsOpenHere, edgeOf } from './composer-edge';
import { useComposerLayout } from './composer-layout';
import { ComposerTray } from './composer-tray';
import { ComposerPhoneTray } from './composer-trays';
import type { ComposerProps } from './composer-types';
import { ComposerTypography } from './composer-typography';

export type {
  ComposerDraft,
  ComposerProps,
  ComposerConversation,
  ComposerConversationMutes,
} from './composer-types';

export type { ComposerAttachment } from '../composer-attachment-card/composer-attachment-card';

export function Composer(props: ComposerProps): React.JSX.Element {
  return (
    <ComposerTypography>
      <QueueEditorsProvider command={queueCommand(props.promptQueue)}>
        <ComposerBody {...props} />
      </QueueEditorsProvider>
    </ComposerTypography>
  );
}

function ComposerBody(input: ComposerProps): React.JSX.Element {
  const props = useQueueComposer(input);
  const sendState = sendButtonState(props);
  const layout = useComposerLayout(props, sendState);
  useComposerToasts(props);

  const conversation = props.conversation;

  const announcement = conversationIsOpenHere(conversation)
    ? conversation.announcement
    : undefined;

  return (
    <View nativeID={layout.composerId} className={useComposerClass()}>
      <ComposerPhoneTray {...layout} />
      <ComposerTray {...layout} />
      <ComposerControls key={props.queueEdit?.id ?? 'draft'} {...layout} />
      {Platform.OS !== 'web' && edgeOf(props)}
      {Platform.OS === 'web' ? (
        <View role="status" aria-live="polite" aria-atomic className="sr-only">
          {announcement}
        </View>
      ) : (
        announcement
      )}
    </View>
  );
}

// Filled, the Composer takes the Session column's height for its request.
function useComposerClass(): string {
  return cn(
    'w-full min-h-0 shrink items-center',
    useSessionFill().filled && filledClass,
  );
}

function useComposerToasts(props: ComposerProps): void {
  const { error, errorKey } = props;
  const attachments = oversizedAttachments(props.draft.attachments);
  const first = attachments[0];

  const key = attachments
    .map(({ id }) => id)
    .sort()
    .join('\n');

  useErrorToast(error ? { title: error, key: errorKey } : undefined);
  useErrorToast(
    first
      ? {
          title: `Attachment exceeds ${attachmentLimitMebibytes(first.mimeType)} MB.`,
          key,
        }
      : undefined,
  );
}
