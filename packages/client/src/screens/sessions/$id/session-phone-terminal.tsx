import {
  Menu,
  MenuTrigger,
  type MenuAction,
} from '@repo/kit/primitives/overlays/menu';
import { EmptyState } from '@repo/kit/primitives/status/empty-state';
import type { ReactElement } from 'react';
import type { SessionPanels, SessionRuns } from '#features/sessions';
import { openNewShell } from './sections/runs-section';
import {
  endTerminalTab,
  runTabKey,
  shellTabKey,
  TerminalTabBody,
  terminalTabOf,
} from './session-terminal-tabs';

interface PhoneTerminalProps {
  controls: SessionRuns;
  panels: Pick<SessionPanels, 'select' | 'close'>;
  // The Terminal the view shows.
  tabKey: string;
}

// Every Terminal the Session has: each Run's own, then the shells a person opened.
function terminalChoices(
  { runs, shells = [] }: SessionRuns,
  shown: string,
  select: (key: string) => void,
): MenuAction[] {
  const choice = (key: string, label: string): MenuAction => ({
    label,
    icon: 'terminal',
    selected: key === shown,
    onPress: () => select(key),
  });

  return [
    ...runs.map(({ name }) => choice(runTabKey(name), name)),
    ...shells.map(({ id, name }) => choice(shellTabKey(id), name)),
  ];
}

// The phone names the Terminal it shows in a picker over the Terminals, with New Terminal after them.
function TerminalPicker({
  controls,
  panels,
  tabKey,
  title,
}: PhoneTerminalProps & { title: string }): ReactElement {
  const openNew = openNewShell(controls, panels);

  const actions: MenuAction[] = [
    ...terminalChoices(controls, tabKey, panels.select),
    ...(openNew
      ? [
          {
            label: 'New Terminal',
            icon: 'add' as const,
            section: {},
            onPress: openNew,
          },
        ]
      : []),
  ];

  return (
    <Menu
      accessibilityLabel={`Terminal, ${title}`}
      align="start"
      trigger={<MenuTrigger label={title} icon="terminal" />}
      actions={actions}
    />
  );
}

// The picker switches Terminals without pushing another sheet page.
export function PhoneTerminal(props: PhoneTerminalProps): ReactElement {
  const { controls, panels, tabKey } = props;
  const tab = terminalTabOf(controls, tabKey);

  if (!tab)
    return (
      <EmptyState
        icon="terminal"
        title="This Terminal is no longer available"
      />
    );

  const close = (): void => {
    endTerminalTab(controls, tab);
    panels.close(tabKey);
  };

  return (
    <TerminalTabBody
      key={tab.key}
      tab={tab}
      controls={controls}
      visible
      compact
      onClose={close}
      picker={<TerminalPicker {...props} title={tab.title} />}
    />
  );
}
