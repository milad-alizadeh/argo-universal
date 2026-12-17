import { Directory, File, Paths } from 'expo-file-system';
import { handedFilesAt, type PickedAttachment } from '#features/composer';
import {
  readSessionRequest,
  type SessionRequest,
  sessionRequestFile,
  sessionRequestFolder,
} from './session-request';

export interface TakenSessionRequest {
  request: SessionRequest;
  picked: PickedAttachment[];
  // Deletes the request's files once its Prompt has been sent.
  discard: () => void;
}

const taking = new Map<string, Promise<TakenSessionRequest | undefined>>();

async function readFromCaches(
  id: string,
): Promise<TakenSessionRequest | undefined> {
  const folder = sessionRequestFolder(id);

  if (!folder) return undefined;
  const directory = new Directory(Paths.cache, folder);
  const file = new File(directory, sessionRequestFile);

  if (!file.exists) return undefined;
  const request = readSessionRequest(await file.text());
  // Each request is taken once: the next link with the same id finds nothing.
  file.delete();

  if (!request) return undefined;
  const picked = await handedFilesAt(
    request.files.map(({ name, mimeType }) => ({
      uri: new File(directory, name).uri,
      name,
      mimeType,
    })),
  );

  return {
    request,
    picked,
    discard: () => {
      if (directory.exists) directory.delete();
    },
  };
}

/*
 * The request the Start Session App Shortcut left in the App's Caches, taken once. A request already taken in this
 * run of the App answers the same, so a page drawn twice reads it once. Undefined when there is none to take.
 */
export function takeSessionRequest(
  id: string,
): Promise<TakenSessionRequest | undefined> {
  const taken =
    taking.get(id) ?? readFromCaches(id).catch((): undefined => undefined);
  taking.set(id, taken);

  return taken;
}
