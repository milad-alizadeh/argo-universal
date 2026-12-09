import type { SessionInfo } from '@repo/contracts';
import type { SessionRowItem } from '@repo/contracts/plugins/wire';
import type { SharedValue } from 'react-native-reanimated';
import { sessionStatusLabels } from '../../session-status-dot';
import type { ChangeStageProps } from '../change-stage/change-stage';

export type ListedSessionInfo = SessionInfo & {
  originalSessionId?: string;
  listedServerId?: string;
  remoteServerName?: string;
};

export interface SessionRowProps {
  session: ListedSessionInfo;
  logo: string;
  logoMotion?: SharedValue<boolean>;
  selected?: boolean;
  pullRequest?: ChangeStageProps;
  // How long ago the Session was last active: it ends a quiet Session's title line.
  age?: string;
  // What the Plugins add to the row: meta-line items after Argo's own, the rest behind "+N".
  plugins?: SessionRowPlugins;
  // Opens a Plugin's page, when one of its items is pressed.
  onOpenPluginPage?: OpenPluginItemPage;
  onSelect: (sessionId: string) => void;
  onRename?: (sessionId: string) => void;
  onArchive?: (sessionId: string) => void;
  onUnarchive?: (sessionId: string) => void;
}

// One Plugin item on a Session row, with the Plugin it came from.
export interface SessionRowPluginItem {
  // Unique in its row: two Plugins, or one, may send the same text.
  key: string;
  pluginId: string;
  pluginName: string;
  item: SessionRowItem;
}

// A Session row's Plugin content under this Device's choices (ADR-0035): the items that fit, the rest behind "+N".
export interface SessionRowPlugins {
  items: readonly SessionRowPluginItem[];
  more: readonly SessionRowPluginItem[];
}

export type OpenPluginItemPage = (pluginId: string, path: string) => void;

// A working Session shows no time: its dot already says it is live, so "now" would only repeat it.
export const quietAge = ({
  session,
  age,
}: Pick<SessionRowProps, 'session' | 'age'>): string | undefined =>
  session.status === 'running' ? undefined : age;

/*
 * What a screen reader says for the row: its press target is named by this label and reads no text from its lanes, so
 * the Archived pill that the meta line draws is said here too.
 */
export const sessionRowLabel = (session: ListedSessionInfo): string =>
  [
    session.title,
    session.remoteServerName,
    sessionStatusLabels[session.status],
    session.archivedAt === null ? undefined : 'Archived',
  ]
    .filter(Boolean)
    .join(', ');
