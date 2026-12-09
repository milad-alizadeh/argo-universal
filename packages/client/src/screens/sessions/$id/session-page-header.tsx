import { Action } from '@repo/kit/primitives/actions/action';
import { ScreenStackHeader } from '@repo/kit/primitives/scaffolds/screen';
import { SizeClass } from '@repo/kit/size-class/size-class';
import type * as React from 'react';
import { useMemo } from 'react';
import {
  type SessionPanels,
  type SessionPanelsState,
  type SessionPluginActions,
} from '#features/sessions';
import {
  feedTrayInsetClass,
  SessionColumn,
  useFeedTrayInset,
} from '#lib/product/session-column';
import { openNewShell } from './sections/runs-section';
import { simulatorTabKey } from './sections/simulator-section';
import type { SessionHeaderPage } from './session-detail-view';
import {
  sessionHeaderActions,
  sessionTitleBarActions,
} from './session-header-actions';
import { sessionPageTitle } from './session-page-title';
import { terminalEntry } from './session-terminal-entry';
import { runTabKey, shellTabKey } from './session-terminal-keys';
import {
  type HeaderPlacement,
  type ToggleWorkbenchCard,
  usePluginHeaderActions,
} from './use-plugin-header-actions';
import { type WorkbenchCards, toggleCardSheet } from './use-workbench-cards';

const noPluginActions: SessionPluginActions = { beside: [], menu: [] };

const pluginActionsOf = (props: SessionHeaderPage): SessionPluginActions =>
  (props.state === 'open' && props.header.pluginActions) || noPluginActions;

// The Session's header declares its Actions once. Compact widths also offer the Workbench's sections.
export function SessionPageHeader({
  page,
}: {
  page: SessionHeaderPage;
}): React.JSX.Element {
  const inset = useFeedTrayInset(
    page.state === 'open' ? page.opensAtStart : true,
  );

  const headingColumn = (children: React.ReactNode): React.JSX.Element => (
    <SessionColumn className={inset ? feedTrayInsetClass : undefined}>
      {children}
    </SessionColumn>
  );

  return (
    <SizeClass
      compact={compactHeader(page)}
      wide={wideHeader(page, headingColumn)}
    />
  );
}

type OpenProps = Extract<SessionHeaderPage, { state: 'open' }>;

// A phone's view is shown only while its sheet is allowed, which a blur dismisses.
const terminalState = (
  props: OpenProps,
  compact: boolean,
  panels: SessionPanels,
): SessionPanelsState =>
  compact && props.phoneVisible === false ? { tabs: [] } : panels.state;

// Every Terminal to open, then New Terminal: what the icon offers while no Terminal is open.
function terminalChoices(
  props: OpenProps,
  panels: SessionPanels,
): React.JSX.Element[] {
  const { runs } = props;
  const openNew = openNewShell(runs, panels);

  const terminals = [
    ...(runs?.runs ?? []).map(({ name }) => ({ key: runTabKey(name), name })),
    ...(runs?.shells ?? []).map(({ id, name }) => ({
      key: shellTabKey(id),
      name,
    })),
  ];

  return [
    ...(terminals.length
      ? [
          <Action.Section key="terminals">
            {terminals.map(({ key, name }) => (
              <Action
                key={key}
                label={name}
                icon="terminal"
                onPress={() => panels.select(key)}
              />
            ))}
          </Action.Section>,
        ]
      : []),
    ...(openNew
      ? [
          <Action.Section key="new">
            <Action
              key="new-terminal"
              label="New Terminal"
              icon="add"
              onPress={openNew}
            />
          </Action.Section>,
        ]
      : []),
  ];
}

// The Terminal icon shows or hides the Terminal view, and offers the Terminals and New Terminal while none is open.
function terminalActions(
  props: SessionHeaderPage,
  compact: boolean,
): React.JSX.Element[] {
  if (props.state !== 'open' || !props.inspectorPanels) return [];

  const panels = props.inspectorPanels;

  const entry = terminalEntry(
    props.runs,
    terminalState(props, compact, panels),
  );

  if (entry.kind === 'choose') {
    const choices = terminalChoices(props, panels);

    return choices.length
      ? [
          <Action key="terminal" label="Terminal" icon="terminal">
            {choices}
          </Action>,
        ]
      : [];
  }

  if (entry.kind === 'hide')
    return [
      <Action
        key="terminal"
        label="Hide Terminal"
        icon="terminal"
        selected
        onPress={panels.hide}
      />,
    ];

  return [
    <Action
      key="terminal"
      label="Show Terminal"
      icon="terminal"
      onPress={() => panels.select(entry.key)}
    />,
  ];
}

// The Simulator icon shows or hides the device preview; on a phone it opens the Simulator's own screen. A Checkout with no app, no iOS project and no device has nothing to toggle.
function simulatorActions(
  props: SessionHeaderPage,
  compact: boolean,
): React.JSX.Element[] {
  if (props.state !== 'open' || !props.inspectorPanels) return [];

  if (!props.simulator?.status.available) return [];

  const panels = props.inspectorPanels;

  // A phone pushes the Simulator as a screen of its own, which Back leaves, so there is nothing to toggle.
  if (compact && props.onShowSimulator)
    return [
      <Action
        key="simulator"
        label="Show Simulator"
        icon="phone"
        onPress={props.onShowSimulator}
      />,
    ];

  const live =
    compact && props.phoneVisible === false ? undefined : panels.state.shown;

  const shown = live === simulatorTabKey;

  return [
    <Action
      key="simulator"
      label={shown ? 'Hide Simulator' : 'Show Simulator'}
      icon="phone"
      selected={shown}
      onPress={shown ? panels.hide : () => panels.select(simulatorTabKey)}
    />,
  ];
}

const menuOf = (
  props: SessionHeaderPage,
):
  | Extract<SessionHeaderPage, { state: 'open' }>['header']['menu']
  | undefined => (props.state === 'open' ? props.header.menu : undefined);

// A phone keeps the Session's actions under ⋯ in its stack header.
function compactHeader(props: SessionHeaderPage): React.JSX.Element {
  return (
    <ScreenStackHeader
      title={sessionPageTitle(props)}
      actions={sessionHeaderActions(menuOf(props), pluginActionsOf(props), {
        workbench: props.state === 'open' ? props.onOpenWorkbench : undefined,
        terminal: [
          ...simulatorActions(props, true),
          ...terminalActions(props, true),
        ],
      })}
    />
  );
}

/*
 * A wide window titles the Session in its title bar, as Claude's and Codex's do: the title opens the Session's menu,
 * and the direct Actions sit beside it. Where no title bar is offered the heading stays at the column's top.
 */
function wideHeader(
  props: SessionHeaderPage,
  headingColumn: React.ComponentProps<
    typeof ScreenStackHeader
  >['headingColumn'],
): React.JSX.Element {
  const { titleMenu, actions } = sessionTitleBarActions(
    menuOf(props),
    pluginActionsOf(props),
    [...simulatorActions(props, false), ...terminalActions(props, false)],
  );

  return (
    <ScreenStackHeader
      inTitleBar
      headingColumn={headingColumn}
      title={sessionPageTitle(props)}
      titleMenu={titleMenu}
      actions={actions}
    />
  );
}

const withPluginActions = (
  props: SessionHeaderPage,
  pluginActions: SessionPluginActions,
): SessionHeaderPage =>
  props.state === 'open'
    ? { ...props, header: { ...props.header, pluginActions } }
    : props;

// The Session the header belongs to, and the Workbench cards its actions toggle.
interface HeaderCards {
  sessionId: string;
  cards: WorkbenchCards;
}

interface ConnectedHeaderProps extends HeaderCards {
  page: SessionHeaderPage;
}

// The header on the App: the enabled Plugins' actions, read from their manifests, join Argo's.
export function ConnectedSessionHeader(
  props: ConnectedHeaderProps,
): React.JSX.Element {
  return (
    <SizeClass
      compact={<PlacedSessionHeader {...props} compact />}
      wide={<PlacedSessionHeader {...props} compact={false} />}
    />
  );
}

// A phone has no Workbench column, so a card opens as the Inspector's sheet; a wide window shows it in the column.
const cardToggle = (
  cards: WorkbenchCards,
  panels: SessionPanels | undefined,
  compact: boolean,
): ToggleWorkbenchCard =>
  compact && panels ? toggleCardSheet(panels) : cards.toggle;

// Where the header sits, and how its card actions toggle and which cards have something to show.
const headerPlacement = (
  { sessionId, cards }: HeaderCards,
  compact: boolean,
  toggleCard: ToggleWorkbenchCard,
): HeaderPlacement => ({
  sessionId,
  compact,
  toggleCard,
  filled: cards.filled,
});

// The Inspector's tabs, which a header action opens a card's sheet in; a Session that is not open yet has none.
const panelsOf = (page: SessionHeaderPage): SessionPanels | undefined =>
  page.state === 'open' ? page.inspectorPanels : undefined;

// One size class's header: a compact window keeps every Plugin action in "…", a wide one gives the first an icon.
function PlacedSessionHeader({
  page,
  sessionId,
  cards,
  compact,
}: ConnectedHeaderProps & { compact: boolean }): React.JSX.Element {
  const panels = panelsOf(page);

  const toggleCard = useMemo(
    () => cardToggle(cards, panels, compact),
    [cards, panels, compact],
  );

  const pluginActions = usePluginHeaderActions(
    headerPlacement({ sessionId, cards }, compact, toggleCard),
  );

  // The page with the Plugins' actions: the same object until either changes, so a chunk of a streaming reply does not redraw the title bar.
  const placed = useMemo(
    () => withPluginActions(page, pluginActions),
    [page, pluginActions],
  );

  return <SessionPageHeader page={placed} />;
}
