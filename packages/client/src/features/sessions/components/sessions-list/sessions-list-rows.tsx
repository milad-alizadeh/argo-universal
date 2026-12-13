import {
  ListTreeContext,
  sameTreeRow,
  type TreeRow,
} from '@repo/kit/list-tree';
import { ListItem } from '@repo/kit/primitives/lists/list-item';
import type * as React from 'react';
import { memo, useCallback } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import {
  ProjectHeading,
  type ProjectHeadingProps,
} from '../project-heading/project-heading';
import { SessionRow, type SessionRowProps } from '../session-row/session-row';
import {
  emptyRowClassName,
  headingClassName,
  rowFade,
  useRowClassName,
} from './sessions-list-row-motion';

export function NoSessionsYet(): React.JSX.Element {
  return (
    <View className={emptyRowClassName}>
      <ListItem title="No Sessions yet." tone="muted" multiline />
    </View>
  );
}

export type SessionListRowProps = Pick<
  SessionRowProps,
  | 'session'
  | 'logo'
  | 'logoMotion'
  | 'selected'
  | 'age'
  | 'plugins'
  | 'onOpenPluginPage'
  | 'onSelect'
  | 'onRename'
  | 'onArchive'
  | 'onUnarchive'
> & {
  tree?: TreeRow;
  // Fades the row in as it mounts.
  animate?: boolean;
  // Fades the row out before its Project collapses.
  closing?: boolean;
};

const rowSurface = (
  animate: boolean | undefined,
): ReturnType<typeof rowFade> & { testID: string } => ({
  testID: 'session-row-surface',
  ...rowFade(animate),
});

type RowValues = Omit<SessionListRowProps, 'tree'>;

// Whether a row's props other than its tree place are the same ones: the same names, each holding the same value.
function sameOtherProps(before: RowValues, after: RowValues): boolean {
  const kept = new Map(Object.entries(after));
  const entries = Object.entries(before);

  return (
    entries.length === kept.size &&
    entries.every(
      ([key, value]) => kept.has(key) && Object.is(value, kept.get(key)),
    )
  );
}

// The list builds every row's place in the tree again whenever it draws, so a row redraws for its place only when the lane it draws changes.
const sameRow = (
  { tree: placeBefore, ...before }: SessionListRowProps,
  { tree: placeAfter, ...after }: SessionListRowProps,
): boolean =>
  sameTreeRow(placeBefore, placeAfter) && sameOtherProps(before, after);

// Each row is held in a container of its own, so the space between rows is the container's: web rows sit 2 apart, flat; a phone's cards and grouped rows space themselves.
export const SessionListRow = memo(function SessionListRow({
  animate,
  closing,
  ...props
}: SessionListRowProps) {
  return (
    <Animated.View
      {...rowSurface(animate)}
      className={useRowClassName(closing)}
    >
      <SessionTreeRow {...props} />
    </Animated.View>
  );
}, sameRow);

export interface ProjectListHeadingProps {
  id: string;
  projectId: string;
  name: string;
  collapsed: boolean;
  onToggle: (id: string) => void;
  onNewSession?: (projectId: string) => void;
  onProjectSettings?: (projectName: string, projectId: string) => void;
  onRemoveProject?: (projectName: string, projectId: string) => void;
}

function useProjectAction(
  action: ((argument: string) => void) | undefined,
  argument: string,
): (() => void) | undefined {
  const run = useCallback(() => action?.(argument), [action, argument]);

  return action ? run : undefined;
}

type HeadingActions = Pick<
  ProjectHeadingProps,
  'onToggle' | 'onAdd' | 'onProjectSettings' | 'onRemove'
>;

// A call that names the Project, kept to one identity per Project.
function useNamedProjectAction(
  action: ((projectName: string, projectId: string) => void) | undefined,
  name: string,
  projectId: string,
): (() => void) | undefined {
  const run = useCallback(
    () => action?.(name, projectId),
    [action, name, projectId],
  );

  return action ? run : undefined;
}

function useHeadingActions(props: ProjectListHeadingProps): HeadingActions {
  const { id, onToggle } = props;
  const toggle = useCallback(() => onToggle(id), [id, onToggle]);

  const { name, projectId } = props;

  return {
    onToggle: toggle,
    onAdd: useProjectAction(props.onNewSession, projectId),
    onProjectSettings: useNamedProjectAction(
      props.onProjectSettings,
      name,
      projectId,
    ),
    onRemove: useNamedProjectAction(props.onRemoveProject, name, projectId),
  };
}

export const ProjectListHeading = memo(function ProjectListHeading(
  props: ProjectListHeadingProps,
) {
  const actions = useHeadingActions(props);

  return (
    <View className={headingClassName(props.collapsed)}>
      <ProjectHeading
        name={props.name}
        collapsed={props.collapsed}
        {...actions}
      />
    </View>
  );
});

function SessionTreeRow({
  tree,
  ...props
}: SessionListRowProps): React.JSX.Element {
  return (
    <ListTreeContext value={tree ?? null}>
      <SessionRow {...props} />
    </ListTreeContext>
  );
}
