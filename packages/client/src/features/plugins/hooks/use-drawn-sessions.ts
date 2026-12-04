import { LiteDebouncer } from '@tanstack/pacer-lite';
import { useEffect, useState } from 'react';

// The drawn rows settle for this long before the list asks the Plugins about them, so a scroll asks once it stops.
const drawnSettleMilliseconds = 200;

const noSessions: ReadonlySet<string> = new Set();

interface DrawnSessions {
  drawn: ReadonlySet<string>;
  onRowsDrawn: (sessionIds: readonly string[]) => void;
}

// The Sessions whose rows the list draws, once they stop changing.
export function useDrawnSessions(): DrawnSessions {
  const [drawn, setDrawn] = useState(noSessions);

  const [settle] = useState(
    () =>
      new LiteDebouncer(
        (sessionIds: readonly string[]) => setDrawn(new Set(sessionIds)),
        { wait: drawnSettleMilliseconds },
      ),
  );

  useEffect(() => settle.cancel, [settle]);

  return { drawn, onRowsDrawn: settle.maybeExecute };
}
