import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import type { ReactElement } from 'react';
import { themeChoices } from '#features/settings';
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
>;

const options = themeChoices.map(({ value, label }) => ({ value, label }));

/*
 * The Theme group's one row, Appearance, opens no page; its Picker chooses the theme in place. Appearance belongs to
 * this Device rather than to the Server, which only a Server this Device paired with has to say (ADR-0022).
 */
export const themeSection = (props: ThemeProps): ReactElement => (
  <FieldGroup.Section title={props.paired ? 'This Device' : 'Theme'}>
    {matchesSearch('Appearance', props.query) ? appearanceRow(props) : null}
    {props.paired && matchesSearch('Notifications', props.query)
      ? notificationLink(props)
      : null}
  </FieldGroup.Section>
);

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
