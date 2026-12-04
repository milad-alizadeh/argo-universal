import { type JSX, useCallback, useEffect, useState } from 'react';
import type { ChangesStoryFixture } from '../../../features/changes/view/changes-story.mocks';
import { ChangesInspectorStory } from './session-changes-sheet.mocks';
import {
  firstDiffPage,
  largeFile,
  loadedDiffPages,
} from './session-changes.test.mocks';

const continuation = new EventTarget();

export function deliverDiffContinuation(): void {
  continuation.dispatchEvent(new Event('load'));
}

export function DiffPageStory({
  changes,
}: {
  changes: ChangesStoryFixture;
}): JSX.Element {
  const [requested, request] = useState(false);
  const [delivered, deliver] = useState(false);

  useEffect(() => {
    const load = (): void => deliver(true);
    continuation.addEventListener('load', load);

    return (): void => continuation.removeEventListener('load', load);
  }, []);

  const loadDiff = useCallback((path: string) => {
    if (path === largeFile) request(true);
  }, []);

  const page = requested && delivered ? loadedDiffPages : firstDiffPage;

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
