import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import {
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
} from 'expo-image-picker';
import type { PickedAttachment } from '../utils/attachment-draft';
import {
  pickFiles as chooseFiles,
  pickImages as chooseImages,
  pickedImages,
} from './attachment-picker';

export { droppedFiles } from './attachment-picker';

const fileAt = (uri: string): File => new File(uri);

export const pickImages = (): Promise<PickedAttachment[]> =>
  chooseImages(launchImageLibraryAsync, fileAt);

export const pickFiles = (): Promise<PickedAttachment[]> =>
  chooseFiles(getDocumentAsync, fileAt);

export async function pickCamera(): Promise<PickedAttachment[]> {
  const permission = await requestCameraPermissionsAsync();

  if (!permission.granted) throw new Error('Camera access is unavailable');

  return pickedImages(
    await launchCameraAsync({ mediaTypes: ['images'], quality: 1 }),
    fileAt,
  );
}
