import { type JSX, useCallback, useState } from 'react';
import type { ChangesStoryFixture } from './session-changes-props.mocks';
import { ChangesInspectorStory } from './session-changes-sheet.mocks';
import {
  firstDiffPage,
  largeFile,
  loadedDiffPages,
} from './session-changes.test.mocks';

export function DiffPageStory({
  changes,
}: {
  changes: ChangesStoryFixture;
}): JSX.Element {
  const [next, setNext] = useState(false);
  const loadDiff = useCallback((path: string) => {
    if (path === largeFile) setNext(true);
  }, []);
  const page = next ? loadedDiffPages : firstDiffPage;
  const shown = {
    ...changes,
    onLoadDiff: loadDiff,
    diffs: {
      ...changes.diffs,
      [largeFile]: page.diffs?.[largeFile] ?? { pages: [] },
    },
  };

  return <ChangesInspectorStory changes={shown} />;
}
