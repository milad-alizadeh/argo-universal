import { useFloatingHeaderHeight } from '@repo/kit/floating-header';
import {
  Menu,
  MenuTrigger,
  type MenuAction,
} from '@repo/kit/primitives/overlays/menu';
import type { ReactElement } from 'react';
import { View } from 'react-native';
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
  panels: SessionPanels;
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

// A phone shows one Terminal full screen in the Feed's place, from the header's Terminal icon or a Run's row.
export function PhoneTerminal(props: PhoneTerminalProps): ReactElement | null {
  return <PhoneTerminalView {...props} top={useFloatingHeaderHeight()} />;
}

// Unlike the Feed, a Terminal has no native scroller to inset its content under a floating header.
export function PhoneTerminalView(
  props: PhoneTerminalProps & { top: number },
): ReactElement | null {
  const { controls, panels, tabKey } = props;
  const tab = terminalTabOf(controls, tabKey);

  if (!tab) return null;

  const close = (): void => {
    endTerminalTab(controls, tab);
    panels.close(tabKey);
  };

  return (
    <View className="min-h-0 flex-1" style={{ marginTop: props.top }}>
      <TerminalTabBody
        tab={tab}
        controls={controls}
        visible
        compact
        onClose={close}
        picker={<TerminalPicker {...props} title={tab.title} />}
      />
    </View>
  );
}
