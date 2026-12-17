import {
  attachmentMime,
  inlineTextLimitBytes,
  isPlainText,
  isPromptImage,
  isVideoAttachment,
} from '@repo/contracts';
import type { getDocumentAsync } from 'expo-document-picker';
import type { File } from 'expo-file-system';
import type {
  launchImageLibraryAsync,
  ImagePickerResult,
} from 'expo-image-picker';
import type { PickedAttachment } from '../utils/attachment-draft';

interface ChosenFile {
  key: string;
  name: string;
  uri: string;
  bytes: number;
  mimeType: string;
  file: Blob;
}

// A file the Agent would read inline shows its first lines; Expo's native File can't slice, so it is read whole.
const previewCharacters = 2048;

let picked = 0;

function canPreview(chosen: ChosenFile): boolean {
  return (
    !isPromptImage(chosen.mimeType) &&
    !isVideoAttachment(chosen.mimeType) &&
    chosen.bytes <= inlineTextLimitBytes
  );
}

async function readPreview(chosen: ChosenFile): Promise<string | undefined> {
  if (!canPreview(chosen)) return;
  const text = await chosen.file.text();

  return isPlainText(text) ? text.slice(0, previewCharacters) : undefined;
}

async function toPickedAttachment(
  chosen: ChosenFile,
): Promise<PickedAttachment> {
  picked += 1;

  return {
    attachment: await attachmentDescription(chosen, picked),
    file: chosen.file,
  };
}

async function attachmentDescription(
  chosen: ChosenFile,
  occurrence: number,
): Promise<PickedAttachment['attachment']> {
  return {
    id: `${chosen.key}#${occurrence}`,
    name: chosen.name,
    uri: chosen.uri,
    bytes: chosen.bytes,
    mimeType: chosen.mimeType,
    preview: await readPreview(chosen).catch((): undefined => undefined),
  };
}

type FileAt = (uri: string) => File | globalThis.File;

interface PickerAsset {
  uri: string;
  mimeType?: string | null;
  file?: Blob;
}

type Described = Pick<ChosenFile, 'key' | 'name'> & { bytes?: number | null };

// The browser gives its own File; Expo's fetch rejects React Native `{uri}` FormData parts, so native sends an expo-file-system File.
function fromPicker<Asset extends PickerAsset>(
  assets: readonly Asset[],
  fileAt: FileAt,
  describe: (asset: Asset, file: File | Blob) => Described,
): Promise<PickedAttachment[]> {
  return Promise.all(
    assets.map((asset) => describePicked(asset, fileAt, describe)),
  );
}

function describePicked<Asset extends PickerAsset>(
  asset: Asset,
  fileAt: FileAt,
  describe: (asset: Asset, file: File | Blob) => Described,
): Promise<PickedAttachment> {
  const file = asset.file ?? fileAt(asset.uri);
  const { key, name, bytes } = describe(asset, file);

  return toPickedAttachment({
    key,
    name,
    uri: asset.uri,
    bytes: bytes ?? file.size,
    mimeType: attachmentMime(asset.mimeType || file.type, name),
    file,
  });
}

function imageName(file: File | Blob): string {
  return 'name' in file ? file.name : 'Image';
}

// Opens the photo library, or the browser's file chooser, and returns none when the user cancels.
export async function pickLibraryMedia(
  openLibrary: typeof launchImageLibraryAsync,
  fileAt: FileAt,
): Promise<PickedAttachment[]> {
  return pickedMedia(
    await openLibrary({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      quality: 1,
    }),
    fileAt,
  );
}

export function pickedMedia(
  result: ImagePickerResult,
  fileAt: FileAt,
): Promise<PickedAttachment[]> {
  if (result.canceled) return Promise.resolve([]);

  return fromPicker(result.assets, fileAt, (asset, file) => ({
    key: asset.assetId ?? asset.uri,
    name: asset.fileName ?? imageName(file),
    bytes: asset.fileSize,
  }));
}

export async function pickFiles(
  openFiles: typeof getDocumentAsync,
  fileAt: FileAt,
): Promise<PickedAttachment[]> {
  const result = await openFiles({ multiple: true, base64: false });

  if (result.canceled) return [];

  return fromPicker(result.assets, fileAt, (asset) => ({
    key: asset.uri,
    name: asset.name,
    bytes: asset.size,
  }));
}

export function droppedFiles(
  files: readonly globalThis.File[],
): Promise<PickedAttachment[]> {
  return Promise.all(files.map(droppedAttachment));
}

function droppedAttachment(file: globalThis.File): Promise<PickedAttachment> {
  return toPickedAttachment({
    key: file.name,
    name: file.name,
    uri: URL.createObjectURL(file),
    bytes: file.size,
    mimeType: attachmentMime(file.type, file.name),
    file,
  });
}

// A file another app handed to Argo, such as one a Shortcut passed in.
export interface HandedFile {
  uri: string;
  name: string;
  mimeType?: string;
}

// Files another app handed to Argo, attached as if picked.
export function handedFiles(
  files: readonly HandedFile[],
  fileAt: FileAt,
): Promise<PickedAttachment[]> {
  return fromPicker(files, fileAt, (file) => ({
    key: file.uri,
    name: file.name,
  }));
}
