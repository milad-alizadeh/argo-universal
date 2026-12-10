import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import type { ReactElement } from 'react';
import { Platform } from 'react-native';
import { textSizes, themeChoices, defaultTextSize } from '#features/settings';
import { matchesSearch, notificationsRow } from './settings-list-data';
import type { SettingsListViewProps } from './settings-list-props';

type ThemeProps = Pick<
  SettingsListViewProps,
  | 'theme'
  | 'onThemeChange'
  | 'paired'
  | 'notificationsState'
  | 'onSelect'
  | 'query'
  | 'textSize'
  | 'onTextSizeChange'
>;

const options = themeChoices.map(({ value, label }) => ({ value, label }));

const textSizeOptions = textSizes.map((size) => ({
  value: String(size),
  label: size === defaultTextSize ? `${size} (Default)` : String(size),
}));

/*
 * The Theme group's rows, Appearance and Text size, open no page; their Pickers choose in place. Appearance belongs to
 * this Device rather than to the Server, which only a Server this Device paired with has to say (ADR-0022). Text size
 * is this Device's too, and only the web and desktop Apps have it.
 */
export const themeSection = (props: ThemeProps): ReactElement => (
  <FieldGroup.Section title={props.paired ? 'This Device' : 'Theme'}>
    {matchesSearch('Appearance', props.query) ? appearanceRow(props) : null}
    {props.onTextSizeChange &&
    showsTextSize &&
    matchesSearch('Text size', props.query)
      ? textSizeRow(props.textSize ?? defaultTextSize, props.onTextSizeChange)
      : null}
    {props.paired && matchesSearch('Notifications', props.query)
      ? notificationLink(props)
      : null}
  </FieldGroup.Section>
);

// The text size keys and this row work where the page draws desktop type: the web and desktop Apps.
export const showsTextSize = Platform.OS === 'web';

function notificationLink(props: ThemeProps): ReactElement {
  const row = notificationsRow(props);

  return (
    <FieldGroup.Link
      title={row.label}
      leading="notifications"
      href={row.href}
      value={row.value}
      onPress={() => props.onSelect(row.href)}
    />
  );
}

const appearanceRow = (props: ThemeProps): ReactElement => (
  <FieldGroup.Picker
    title="Appearance"
    leading="appearance"
    presentation="menu"
    value={props.theme ?? 'system'}
    options={options}
    onValueChange={(value) => chooseTheme(props, value)}
  />
);

// The picker reports the option's value, which is always one of the choices.
function chooseTheme(props: ThemeProps, value: string): void {
  const choice = themeChoices.find((entry) => entry.value === value);

  if (choice) props.onThemeChange(choice.value);
}

const textSizeRow = (
  textSize: number,
  onTextSizeChange: (size: number) => void,
): ReactElement => (
  <FieldGroup.Picker
    title="Text size"
    leading="appearance"
    presentation="menu"
    value={String(textSize)}
    options={textSizeOptions}
    onValueChange={(value) => chooseTextSize(value, onTextSizeChange)}
  />
);

// The picker reports the option's value, which is always one of the text sizes.
function chooseTextSize(
  value: string,
  onTextSizeChange: (size: number) => void,
): void {
  const size = textSizes.find((entry) => String(entry) === value);

  if (size !== undefined) onTextSizeChange(size);
}
