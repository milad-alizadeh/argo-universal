import { type EventEmitter, once } from 'node:events';

const disposalDeadlineMs = 250;

type PreviewContents = EventEmitter &
  Pick<Electron.WebContents, 'close' | 'isDestroyed'>;

type PreviewHost = Pick<Electron.BaseWindow, 'destroy' | 'isDestroyed'>;

async function closePreviewContents(contents: PreviewContents): Promise<void> {
  if (contents.isDestroyed()) return;

  const closed = once(contents, 'destroyed', {
    signal: AbortSignal.timeout(disposalDeadlineMs),
  });

  contents.close();

  try {
    await closed;
  } catch {
    // Disposal must return even if Electron never reports destruction.
  }
}

export async function disposeChartPreview(
  host: PreviewHost,
  contents: PreviewContents,
): Promise<void> {
  const closed = closePreviewContents(contents);

  if (!host.isDestroyed()) host.destroy();
  await closed;
}
