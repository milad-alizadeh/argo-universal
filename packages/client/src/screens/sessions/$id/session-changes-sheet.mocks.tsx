import { type JSX, useState } from 'react';
import { View } from 'react-native';
import type { FileDiff } from '#features/feed';
import { type SessionHeaderProps, useSessionPanels } from '#features/sessions';
import { recordedFile } from '../../../../mocks/feed-edit-mock';
import {
  changesProps,
  type ChangesStoryFixture,
  useChangesStory,
} from '../../../features/changes/view/changes-story.mocks';
import { SessionInspector } from './session-inspector';

// Recorded edits: a long modified file, a short one and an added one.
const files = [
  recordedFile('agent-2', 'edit-states'),
  { ...recordedFile('agent-1'), path: '/repo/src/feed.ts' },
  {
    ...recordedFile('agent-1', 'edit-and-command', 'add'),
    path: '/repo/src/new-file.ts',
  },
];

export const changedFiles = changesProps(files);

// A line of code far wider than a phone, as a long call or string literal is.
export const wideLine = (index: number): string =>
  `export const setting${index} = readSetting('workspace.inspector.changes.setting${index}', { fallback: ${index}, watch: true });`;

// An added file of `lines` lines, each far wider than a phone.
export const wideFile = (path: string, lines: number): FileDiff => ({
  ...recordedFile('agent-1'),
  path,
  operation: 'add',
  added: lines,
  removed: 0,
  hunks: [
    {
      header: `@@ -0,0 +1,${lines} @@`,
      lines: Array.from({ length: lines }, (_, line) => ({
        kind: 'added',
        number: line + 1,
        text: wideLine(line),
      })),
    },
  ],
});

const longFile = (index: number): FileDiff =>
  wideFile(
    `/repo/packages/client/src/features/inspector/settings/section-${index}/inspector-settings-section-${index}.ts`,
    160,
  );

// Many long, wide files: the list scrolls far, under its stuck headers and sideways.
export const longChangedFiles = changesProps(
  Array.from({ length: 12 }, (_, index) => longFile(index + 1)),
);

interface Props {
  changes: ChangesStoryFixture;
  header?: SessionHeaderProps;
  folded?: readonly string[];
}

// The panels with the Changes tab already shown.
function useShownPanels(): ReturnType<typeof useSessionPanels> {
  const panels = useSessionPanels(['changes']);
  const [shown, setShown] = useState(false);

  if (!shown) {
    panels.select('changes');
    setShown(true);
  }

  return panels;
}

// The Session's Inspector when wide, and its Changes sheet on a phone.
export function ChangesInspectorStory(props: Props): JSX.Element {
  const panels = useShownPanels();
  const changes = useChangesStory(props.changes);

  return (
    <View className="h-175 w-full flex-row">
      <SessionInspector
        panels={panels}
        changes={props.folded ? { ...changes, folded: props.folded } : changes}
        header={props.header}
      />
    </View>
  );
}
