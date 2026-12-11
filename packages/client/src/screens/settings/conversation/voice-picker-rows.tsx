import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { Text } from '@repo/kit/primitives/content/text';
import { fieldPickerPageLook } from '@repo/kit/primitives/fields/field-picker';
import { List } from '@repo/kit/primitives/lists/list';
import { ListItem } from '@repo/kit/primitives/lists/list-item';
import { useDrillBeside } from '@repo/kit/primitives/overlays/drill';
import type { ReactElement } from 'react';
import { voiceChoices, type VoiceChoice } from './voice-choices';
import {
  voicePickerCopy as copy,
  type ConversationPageProps,
} from './voice-picker-props';

// A popover holds the picker page's plain rows; a pushed page the grouped rows of the Settings around it.
const pageLook = { appearance: 'grouped' } as const;

const listLook = (
  beside: boolean,
): typeof fieldPickerPageLook | typeof pageLook =>
  beside ? fieldPickerPageLook : pageLook;

export function VoiceList(props: ConversationPageProps): ReactElement {
  const choices = voiceChoices(props.settings, props.query);

  return (
    <List
      {...listLook(useDrillBeside())}
      accessibilityLabel={copy.title}
      empty={<Text role="secondary">{copy.empty}</Text>}
    >
      {choiceSection(props, choices.title, choices.voices)}
    </List>
  );
}

// A chosen voice is kept for the next Conversation and, where the account has its sample, heard at once.
function choose(
  props: ConversationPageProps,
  choices: VoiceChoice[],
  next: readonly string[],
): void {
  const pressed = choices.find(({ id }) => id === next[0]);

  if (!pressed) return;

  props.onVoiceChange(pressed.id);

  if (pressed.previewUrl) props.onPreviewVoice(pressed.previewUrl);
  props.close();
}

const selectionOf = (props: ConversationPageProps): string[] =>
  props.settings.voice ? [props.settings.voice] : [];

/*
 * Called, not rendered: the List reads its sections off the `List.Section` elements it is given. A choice closes the
 * page, and the chosen row carries the check. A section the search empties is left out.
 */
function choiceSection(
  props: ConversationPageProps,
  title: string,
  choices: VoiceChoice[],
): ReactElement | null {
  const select = (next: readonly string[]): void =>
    choose(props, choices, next);

  return choices.length > 0 ? (
    <List.Section key={title} title={title} {...singleChoice(props, select)}>
      {choices.map((choice) => conversationRow(props, choice))}
    </List.Section>
  ) : null;
}

const singleChoice = (
  props: ConversationPageProps,
  select: (next: readonly string[]) => void,
): Pick<
  React.ComponentProps<typeof List.Section>,
  'selectionMode' | 'selection' | 'onSelectionChange'
> => ({
  selectionMode: 'single',
  selection: selectionOf(props),
  onSelectionChange: select,
});

const conversationRow = (
  props: ConversationPageProps,
  choice: VoiceChoice,
): ReactElement => (
  <ListItem
    key={choice.id}
    id={choice.id}
    title={choice.label}
    subtitle={choice.subtitle}
    accessibilityLabel={choice.label}
    trailingAccessories={<RowActions {...props} choice={choice} />}
  />
);

type RowProps = ConversationPageProps & { choice: VoiceChoice };

// Play, where the account has a sample of the voice.
function RowActions(props: RowProps): ReactElement | null {
  const { previewUrl, label } = props.choice;

  return previewUrl ? (
    <IconButton
      icon="play"
      size="sm"
      variant="secondary"
      accessibilityLabel={`Play ${label}`}
      onPress={() => props.onPreviewVoice(previewUrl)}
    />
  ) : null;
}
