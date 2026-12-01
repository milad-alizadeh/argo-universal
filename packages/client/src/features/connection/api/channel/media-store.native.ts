import { Directory, File, FileMode, Paths } from 'expo-file-system';
import {
  createFileMediaStore,
  forgetServerFiles,
  rememberServerFiles,
  safeName,
  type MediaDisk,
  type MediaFile,
} from './file-media-store';
import {
  dataUrls,
  memoryMedia,
  type MediaStore,
  withFallback,
} from './media-store-core';

const cacheFolderName = 'argo-media';

const folderOf = (serverId: string): Directory =>
  new Directory(Paths.cache, cacheFolderName, safeName(serverId));

function mediaFile(file: File): MediaFile {
  return {
    uri: file.uri,
    get exists() {
      return file.exists;
    },
    info: () => file.info(),
    write: (bytes) => file.write(bytes),
    writeParts: (parts) => writeParts(file, parts),
    moveOver: (name) =>
      file.move(new File(file.parentDirectory, name), { overwrite: true }),
    delete: () => file.delete(),
  };
}

// One part at a time through a handle, so a video is never whole in memory.
async function writeParts(
  file: File,
  parts: AsyncIterable<Uint8Array>,
): Promise<void> {
  file.create({ overwrite: true });
  const handle = file.open(FileMode.ReadWrite);

  try {
    for await (const part of parts) await handle.writeBytes(part);
  } finally {
    handle.close();
  }
}

const appCache: MediaDisk = {
  folder: (serverId) => {
    const folder = folderOf(serverId);

    return {
      get exists() {
        return folder.exists;
      },
      create: () => folder.create({ intermediates: true, idempotent: true }),
      list: () =>
        folder
          .list()
          .filter((entry) => entry instanceof File)
          .map((file) => mediaFile(file)),
      delete: () => folder.delete(),
    };
  },
  file: (serverId, name) => mediaFile(new File(folderOf(serverId), name)),
};

// What the disk could not take is held in memory instead, as data URIs, up to a size and until the Server is removed.
const fallbackMebibytes = 32;

const bytesPerMebibyte = 1_048_576;

const inMemory = memoryMedia(dataUrls, fallbackMebibytes * bytesPerMebibyte);

// Files in the App's cache directory on iOS and Android.
export function createMediaStore(serverId: string): MediaStore {
  return withFallback(
    createFileMediaStore(appCache, serverId),
    inMemory.store(serverId),
  );
}

export function forgetServerMedia(serverId: string): void {
  forgetServerFiles(appCache, serverId);
  inMemory.forget(serverId);
}

// The Server is paired again, so what arrives for it is kept once more.
export function rememberServerMedia(serverId: string): void {
  rememberServerFiles(appCache, serverId);
  inMemory.remember(serverId);
}
