import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import {
  defaultInspector,
  type InspectorWidth,
} from '../scaffold/inspector-width';

// The pane's width belongs to the Frame and is kept on this Device across launches.
const storageKey = 'inspector-width';

const KeptWidth = z.object({
  width: z.number().positive(),
  contentFloor: z.number().positive().optional(),
});

function parsed(stored: string | null): InspectorWidth | null {
  if (stored === null) return null;

  try {
    return KeptWidth.parse(JSON.parse(stored));
  } catch {
    return null;
  }
}

let writes = Promise.resolve();

function keep(width: InspectorWidth): void {
  writes = writes
    .then(() => AsyncStorage.setItem(storageKey, JSON.stringify(width)))
    .catch((cause: unknown) =>
      console.error('Could not keep the Inspector width', cause),
    );
}

interface KeptInspectorWidth {
  inspectorWidth: InspectorWidth;
  onInspectorWidthChange: (width: InspectorWidth) => void;
  onInspectorWidthDragChange: (dragging: boolean) => void;
}

export function useKeptInspectorWidth(): KeptInspectorWidth {
  const [inspectorWidth, setWidth] = useState(defaultInspector);
  const reading = useRef<Promise<InspectorWidth | null> | null>(null);
  const touched = useRef(false);
  const dragging = useRef(false);
  const draft = useRef<InspectorWidth | null>(null);

  useEffect(() => {
    reading.current ??= writes
      .then(() => AsyncStorage.getItem(storageKey))
      .then(parsed)
      .catch((cause: unknown) => {
        console.error('Could not load the Inspector width', cause);

        return null;
      });
    let shown = true;

    void reading.current.then((width) => {
      if (shown && width && !touched.current) setWidth(width);
    });

    return (): void => {
      shown = false;
    };
  }, []);

  return {
    inspectorWidth,
    onInspectorWidthChange: (width) => {
      touched.current = true;
      setWidth(width);

      if (dragging.current) draft.current = width;
      else keep(width);
    },
    onInspectorWidthDragChange: (active) => {
      dragging.current = active;

      if (active || draft.current === null) return;
      keep(draft.current);
      draft.current = null;
    },
  };
}
