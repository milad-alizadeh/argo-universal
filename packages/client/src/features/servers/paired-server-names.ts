import { useEffect } from 'react';
import type { OpenConnection } from '#features/connection';
import { ownServerId } from '#lib/product/server-scope';
import type { ServerConnections } from './open-server-connections';
import type { ServersStore } from './servers-store';

type ReportName = ServersStore['reportName'];

async function readName(
  open: OpenConnection,
  signal: AbortSignal,
  report: (name: string) => void,
): Promise<void> {
  try {
    const info = await open.client.system.info.query(undefined, { signal });

    if (!signal.aborted) report(info.name);
  } catch {
    // Keep the saved name until a Connection answers.
  }
}

function watchName(
  open: OpenConnection,
  report: (name: string) => void,
): () => void {
  let reading: AbortController | undefined;

  const changed = (): void => {
    if (open.connection.state() !== 'open') {
      reading?.abort();
      reading = undefined;

      return;
    }

    if (reading) return;

    reading = new AbortController();
    void readName(open, reading.signal, report);
  };

  const stop = open.connection.subscribe(changed);

  changed();

  return () => {
    stop();
    reading?.abort();
  };
}

// Pairing may keep an address as a fallback name. Once the App connects, the Server supplies its own name.
export function usePairedServerNames(
  connections: ServerConnections,
  report: ReportName,
): void {
  useEffect(() => {
    const stops = [...connections].flatMap(([id, open]) =>
      id === ownServerId ? [] : [watchName(open, (name) => report(id, name))],
    );

    return (): void => {
      for (const stop of stops) stop();
    };
  }, [connections, report]);
}
