import {
  type ErrorToast,
  useErrorToast,
} from '@repo/kit/primitives/overlays/toast';
import { NativeInspectorPlace } from '@repo/kit/primitives/scaffolds/inspector';
import { SizeClass } from '@repo/kit/size-class/size-class';
import type * as React from 'react';
import { use, useMemo } from 'react';
import type { ComposerProps } from '#features/composer';
import { Feed, type FeedProps } from '#features/feed';
import type { ElicitationFormProps } from '#features/requests';
import {
  serverSilentMessage,
  type SessionBarProps,
  type SessionCalloutProps,
  type StoppedTurnCalloutProps,
  sessionOpenFailedTitle,
  type SessionHeaderProps,
  type SessionPanels,
  type TerminalSignInProps,
} from '#features/sessions';
import { ComposerCover } from '#lib/product/composer-cover';
import { useContentWide } from '#lib/product/content-layout';
import type { DroppedFiles } from '#lib/product/file-drop/file-drop-pane';
import { SessionLayout } from '#lib/product/session-layout';
import { BlankSession } from './blank-session';
import { sessionWorkbench } from './sections/session-sections';
import { simulatorTabKey } from './sections/simulator-section';
import {
  SessionInspector,
  type SessionInspectorContent,
} from './session-inspector';
import { useInspectorContent } from './session-inspector-content';
import { sessionParts } from './session-layout-parts';
import { PhoneTerminal } from './session-phone-terminal';
import { runTabKey, terminalTabOf } from './session-terminal-tabs';
import { useWorkPanels } from './session-work-panels';
import { useInspectorPanels } from './use-inspector-panels';
import { usePhoneSheet } from './use-phone-sheet';
import { useSessionWorkbench } from './use-session-workbench';
import { useSimulatorFollow } from './use-simulator-follow';

export interface OpenSessionViewProps extends SessionInspectorContent {
  header: SessionHeaderProps;
  bar?: SessionBarProps;
  feed: FeedProps;
  composer: ComposerProps;
  inspectorPanels?: SessionPanels;
  onOpenWorkbench?: () => void;
  // Whether a phone shows the Session's views now, which a blur dismisses.
  phoneVisible?: boolean;
  // Pushes the Simulator as its own screen on a phone's stack.
  onShowSimulator?: () => void;
  // Files dropped on the Session's pane attach to the draft.
  onDropFiles: (dropped: DroppedFiles) => void;
  elicitation?: ElicitationFormProps;
  // Sign-in or launch trouble, drawn above the Composer.
  callout?: SessionCalloutProps;
  // The Feed's last Turn stopped early or was interrupted, drawn above the Composer with its Retry.
  stoppedTurn?: StoppedTurnCalloutProps;
  // A terminal sign-in method's panel or sheet.
  signInTerminal?: TerminalSignInProps;
  // Drawn as iOS's long-press preview above a Session's menu: the Feed alone, with nothing to type into.
  preview?: boolean;
  // An archived Session reads only: a banner takes the Composer's place.
  archived?: boolean;
  // Unarchive on that banner. The header menu does not offer it.
  unarchive?: { restoring: boolean; onUnarchive: () => void };
}

export type SessionDetailViewProps =
  // Opening, titled by the Sessions list row it was opened from, when one drew it.
  | { state: 'opening'; title?: string }
  // The Session couldn't load or open; the reason is the Server's, when it gave one.
  | { state: 'failed'; reason?: string }
  // The Server has no Session with the id: the page says so and leads back to the Sessions list.
  | { state: 'missing'; onLeave: () => void }
  | ({ state: 'open' } & OpenSessionViewProps);

// A failed Session stays on its blank opening page: the toast says why, and the Session retries when the Connection reopens.
function failureToast(props: SessionDetailViewProps): ErrorToast | undefined {
  if (props.state !== 'failed') return undefined;

  return {
    title: sessionOpenFailedTitle,
    message: props.reason ?? serverSilentMessage,
  };
}

// What the header draws of an open Session. It leaves out the Feed, which changes with each chunk of a reply, but for whether the Feed opens at its start.
type OpenHeaderPage = { state: 'open' } & Pick<
  OpenSessionViewProps,
  | 'header'
  | 'runs'
  | 'simulator'
  | 'inspectorPanels'
  | 'onOpenWorkbench'
  | 'phoneVisible'
  | 'onShowSimulator'
> & { opensAtStart: boolean };

export type SessionHeaderPage =
  | Exclude<SessionDetailViewProps, { state: 'open' }>
  | OpenHeaderPage;

type DrawHeader = (page: SessionHeaderPage) => React.ReactNode;

const noHeader: DrawHeader = () => null;

export function SessionDetailView({
  drawHeader = noHeader,
  ...props
}: SessionDetailViewProps & { drawHeader?: DrawHeader }): React.JSX.Element {
  useErrorToast(failureToast(props));

  if (props.state === 'open')
    return props.preview ? (
      <ComposerCover.Provider value={0}>
        <Feed {...props.feed} preview />
      </ComposerCover.Provider>
    ) : (
      <OpenSessionView {...props} drawHeader={drawHeader} />
    );

  return (
    <>
      {drawHeader(props)}
      <BlankSession {...props} />
    </>
  );
}

type HeadedSession = OpenSessionViewProps & { drawHeader: DrawHeader };

type PhoneSheet = ReturnType<typeof usePhoneSheet>;

// The header and the Session body share the phone sheet's presentation state.
function OpenSessionView(session: HeadedSession): React.JSX.Element {
  const { drawHeader, ...opened } = session;
  const content = useInspectorContent(opened);

  const phone = usePhoneSheet(
    useInspectorPanels(content, opened.inspectorPanels),
  );

  useSimulatorFollow(opened.simulator?.status.phase, phone.panels);

  const linked = useTerminalLink(opened, phone.panels);
  const props = { ...opened, ...linked };
  const workbench = useSessionWorkbench(props, phone.panels, props.bar);
  const header = useOpenHeader(props, phone, workbench);

  return (
    <>
      {drawHeader(header)}
      <OpenSessionBody {...props} phone={phone} />
      {workbench.sheet}
    </>
  );
}

// A failed start offers the Run's own Terminal, which opens in the panels this view holds.
function useTerminalLink(
  {
    simulator,
    runs,
    onShowSimulator,
  }: Pick<OpenSessionViewProps, 'simulator' | 'runs' | 'onShowSimulator'>,
  panels: SessionPanels,
): Pick<OpenSessionViewProps, 'simulator' | 'runs'> {
  const wide = useContentWide();

  return useMemo(() => {
    if (!simulator) return { simulator, runs };

    const show = (): void => {
      if (!wide && onShowSimulator) onShowSimulator();
      else panels.select(simulatorTabKey);
    };

    return {
      simulator: {
        ...simulator,
        onOpenTerminal: (name: string) => panels.select(runTabKey(name)),
        onShow: show,
      },
      // Play on the Run that starts the app's Metro opens the app in the Simulator, which starts that Run itself.
      runs: runs && {
        ...runs,
        simulatorRuns: simulator.status.appRuns?.map(({ name }) => name),
        onStart: (name: string) => {
          const { appRun, appRuns } = simulator.status;

          if (
            appRuns
              ? !appRuns.some((run) => run.name === name)
              : name !== appRun
          )
            return runs.onStart(name);

          simulator.onPlay(appRuns ? name : undefined);
          show();
        },
      },
    };
  }, [simulator, runs, panels, wide, onShowSimulator]);
}

function useOpenHeader(
  { header, runs, simulator, feed, onShowSimulator }: OpenSessionViewProps,
  phone: PhoneSheet,
  workbench: ReturnType<typeof useSessionWorkbench>,
): OpenHeaderPage {
  const { panels, visible } = phone;
  const { opensAtStart = false } = feed;
  const { open } = workbench;

  return useMemo(
    () => ({
      state: 'open',
      header,
      runs,
      simulator,
      inspectorPanels: panels,
      phoneVisible: visible,
      onShowSimulator,
      onOpenWorkbench: open,
      opensAtStart,
    }),
    [
      header,
      runs,
      simulator,
      panels,
      visible,
      open,
      opensAtStart,
      onShowSimulator,
    ],
  );
}

type SessionBodyProps = OpenSessionViewProps & { phone: PhoneSheet };

function OpenSessionBody({
  phone,
  ...props
}: SessionBodyProps): React.JSX.Element {
  const wide = useContentWide();
  const nativeInspector = use(NativeInspectorPlace);

  const work = useWorkPanels(
    props,
    phone.panels,
    !nativeInspector && phone.visible,
  );

  const content = useInspectorContent(withOpenSubagent(props, work));

  const bar = props.bar;
  const panels = phone.panels;

  const workbench = useMemo(
    () => sessionWorkbench(content, panels, bar),
    [content, panels, bar],
  );

  const layout = withPhoneTerminal(
    sessionParts(withWork(props, work), { panels, workbench, wide }),
    props,
    phone,
  );

  return (
    <>
      <SessionLayout {...layout} />
      <SessionInspector
        {...content}
        panels={panels}
        phoneVisible={phone.visible}
      />
      {work.sheets}
    </>
  );
}

// The Inspector's Agents tab lists the same Subagents, and opens the one the Session has open.
const withOpenSubagent = (
  props: OpenSessionViewProps,
  work: ReturnType<typeof useWorkPanels>,
): OpenSessionViewProps &
  Pick<SessionInspectorContent, 'openSubagentFeed'> => ({
  ...props,
  subagents: work.subagents,
  openSubagentFeed: work.openSubagentFeed,
});

// The Feed's Agent rows open the same Agent sheet or Inspector tab as Workbench.
const withWork = (
  props: OpenSessionViewProps,
  work: ReturnType<typeof useWorkPanels>,
): OpenSessionViewProps => ({
  ...props,
  feed: work.feed,
  subagents: work.subagents,
});

// The view that takes the Feed's place on a phone: the Terminal its panels hold. The Simulator is its own pushed screen.
function phoneView(
  { runs }: Pick<SessionInspectorContent, 'runs'>,
  { panels }: PhoneSheet,
): React.ReactElement | undefined {
  const { shown } = panels.state;

  if (runs && shown && terminalTabOf(runs, shown))
    return <PhoneTerminal controls={runs} panels={panels} tabKey={shown} />;

  return undefined;
}

// A phone shows the Simulator or the Terminal its panels hold in the Feed's place, with no Composer. Only one holds the slot.
function withPhoneTerminal(
  layout: React.ComponentProps<typeof SessionLayout>,
  content: Pick<SessionInspectorContent, 'runs' | 'simulator'>,
  phone: PhoneSheet,
): React.ComponentProps<typeof SessionLayout> {
  const view = phone.visible ? phoneView(content, phone) : undefined;

  if (!view) return layout;

  return {
    ...layout,
    feed: <SizeClass compact={view} wide={layout.feed} />,
    composer: <SizeClass compact={null} wide={layout.composer} />,
  };
}
