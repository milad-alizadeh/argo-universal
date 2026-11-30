import type { getDocumentAsync } from 'expo-document-picker';
import type { launchImageLibraryAsync } from 'expo-image-picker';
import { expect, it, vi } from 'vitest';
import { pickFiles, pickImages } from './attachment-picker';

const unusedFileAt = (): never => {
  throw new Error('The picker already supplied a File');
};

it('offers videos in the photo library and keeps a chosen MOV as a file', async () => {
  const file = new File(['video bytes'], 'recording.mov', {
    type: 'video/quicktime',
  });

  const openLibrary = vi
    .fn<typeof launchImageLibraryAsync>()
    .mockResolvedValueOnce({
      canceled: false,
      assets: [
        { uri: 'blob:recording', width: 1, height: 1, type: 'video', file },
      ],
    });

  const [picked] = await pickImages(openLibrary, unusedFileAt);

  expect(openLibrary).toHaveBeenCalledWith(
    expect.objectContaining({ mediaTypes: ['images', 'videos'] }),
  );
  expect(picked).toMatchObject({
    file,
    attachment: { name: file.name, mimeType: file.type, bytes: file.size },
  });
  expect(picked?.attachment.preview).toBeUndefined();
});

it('accepts an MP4 from Files when the picker omits its media type', async () => {
  const file = new File(['video bytes'], 'recording.MP4');

  const openFiles = vi.fn<typeof getDocumentAsync>().mockResolvedValueOnce({
    canceled: false,
    assets: [{ uri: 'blob:recording', name: file.name, file }],
  });

  const [picked] = await pickFiles(openFiles, unusedFileAt);

  expect(picked).toMatchObject({
    file,
    attachment: { name: file.name, mimeType: 'video/mp4', bytes: file.size },
  });
  expect(picked?.attachment.preview).toBeUndefined();
});
