import { useState, type ReactElement, type ReactNode } from 'react';
import { Text } from '#primitives/content/text';
import { FieldGroup } from '#primitives/fields/field-group';
import { Screen } from '#primitives/scaffolds/screen';
import { EmptyState } from '#primitives/status/empty-state';
import { SettingsLayout } from './settings-layout';
import type {
  SettingsLayoutItem,
  SettingsLayoutProps,
  SettingsLayoutSections,
} from './settings-layout-props';

export const serverGroup = 'Server';

export const deviceGroup = 'This device';

export const noScreens = 'No matching settings';

const page = (item: Omit<SettingsLayoutItem, 'href'>): SettingsLayoutItem => ({
  ...item,
  href: `/settings/${item.id}`,
});

const projects = page({
  id: 'projects',
  title: 'Projects',
  icon: 'folder',
  value: '3',
});

const agents = page({
  id: 'agents',
  title: 'Agents',
  icon: 'agent',
  value: '2',
});

const appearance = page({
  id: 'appearance',
  title: 'Appearance',
  icon: 'appearance',
  value: 'System',
});

const notifications = page({
  id: 'notifications',
  title: 'Notifications',
  icon: 'notifications',
});

const pages = [projects, agents, appearance, notifications];

// Settings in two groups; a phone leaves out Notifications.
const groups = (wide: boolean): SettingsLayoutSections => [
  { title: serverGroup, items: [projects, agents] },
  {
    title: deviceGroup,
    items: wide ? [appearance, notifications] : [appearance],
  },
];

export const exampleSections: SettingsLayoutProps['sections'] = {
  compact: groups(false),
  wide: groups(true),
};

const titleOf = (id: string): string =>
  pages.find((shown) => shown.id === id)?.title ?? id;

// The page a row opens: its title and a line about it.
function ExampleScreen({ id }: { id: string }): ReactElement {
  return (
    <Screen title={titleOf(id)}>
      <Text>{`The ${titleOf(id)} page.`}</Text>
    </Screen>
  );
}

const empty = <EmptyState icon="search" title={noScreens} />;

export const lastGroup = 'Last';

// A group whose row opens no page, as Settings' Theme with its inline Picker.
export const exampleLastSection = (
  <FieldGroup.Section title={lastGroup}>
    <FieldGroup.Value title="Version" value="1.0" />
  </FieldGroup.Section>
);

const noop = (): void => {};

// A last group of choices, as Settings' This Device: a Picker and a Link whose href is its page's row id, the value `selected` holds.
export const exampleChoicesSection = (
  <FieldGroup.Section title="Choices">
    <FieldGroup.Picker
      title="Theme"
      leading="appearance"
      presentation="menu"
      value="system"
      options={[{ value: 'system', label: 'System' }]}
      onValueChange={noop}
    />
    <FieldGroup.Link
      title="Alerts"
      leading="notifications"
      href="notifications"
      onPress={noop}
    />
  </FieldGroup.Section>
);

interface ExampleProps {
  initial?: string;
  sections?: SettingsLayoutProps['sections'];
  lastSection?: ReactNode;
}

// Settings holding the page it shows; a row opens its page, as the App's router does.
export function ExampleSettingsLayout(props: ExampleProps): ReactElement {
  const [shown, setShown] = useState(props.initial);
  const sections = props.sections ?? exampleSections;

  return (
    <SettingsLayout
      {...{ sections, empty }}
      lastSection={props.lastSection}
      selected={shown}
      onSelect={(href) => setShown(href.split('/').at(-1))}
    >
      {shown && <ExampleScreen id={shown} />}
    </SettingsLayout>
  );
}
