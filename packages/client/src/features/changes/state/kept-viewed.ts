import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';
import type { ChangesComparison } from '../view/changes-comparison';
import { comparisonKey } from './changes-state';

// Each path marked Viewed with the fingerprint of the file as it was then; a file that has changed since no longer matches.
export type KeptViewed = Readonly<Record<string, string>>;

export interface KeptViewedStore {
  load: (
    sessionId: string,
    comparison: ChangesComparison,
  ) => Promise<KeptViewed>;
  keep: (
    sessionId: string,
    comparison: ChangesComparison,
    viewed: KeptViewed,
  ) => void;
}

const Marks = z.record(z.string(), z.string());

const keyOf = (sessionId: string, comparison: ChangesComparison): string =>
  `changes-viewed:${comparisonKey(comparison)}:${sessionId}`;

function loadFailed(cause: unknown): null {
  console.error('Could not load the Viewed files', cause);

  return null;
}

function keepFailed(cause: unknown): void {
  console.error('Could not keep the Viewed files', cause);
}

// Text this Device did not write, or wrote in another shape, reads as no marks.
function parsed(stored: string): KeptViewed {
  try {
    const marks = Marks.safeParse(JSON.parse(stored));

    return marks.success ? marks.data : {};
  } catch {
    return {};
  }
}

// Viewed marks kept on this Device, per Session and comparison, written in order; a read waits for the writes before it.
export function keptViewedOnDevice(): KeptViewedStore {
  let writes = Promise.resolve();

  const load = async (
    sessionId: string,
    comparison: ChangesComparison,
  ): Promise<KeptViewed> => {
    await writes;

    const stored = await AsyncStorage.getItem(
      keyOf(sessionId, comparison),
    ).catch(loadFailed);

    return stored === null ? {} : parsed(stored);
  };

  const keep = (
    sessionId: string,
    comparison: ChangesComparison,
    viewed: KeptViewed,
  ): void => {
    const key = keyOf(sessionId, comparison);

    writes = writes
      .then(() =>
        Object.keys(viewed).length > 0
          ? AsyncStorage.setItem(key, JSON.stringify(viewed))
          : AsyncStorage.removeItem(key),
      )
      .catch(keepFailed);
  };

  return { load, keep };
}

export const keptViewed = keptViewedOnDevice();
