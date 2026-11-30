import type { getDocumentAsync } from 'expo-document-picker';
import type { launchImageLibraryAsync } from 'expo-image-picker';
import { expect, it, vi } from 'vitest';
import { pickFiles, pickLibraryMedia } from './attachment-picker';

const unusedFileAt = (): never => {
  throw new Error('The picker already supplied a File');
};

it('offers videos in the photo library and keeps a chosen MOV as a file', async () => {
  const file = new File(['video bytes'], 'recording.mov', {
    type: 'video/quicktime',
  });

  const uri = 'file:///cache/recording.mov';

  const openLibrary = vi
    .fn<typeof launchImageLibraryAsync>()
    .mockResolvedValueOnce({
      canceled: false,
      assets: [
        { uri, width: 1, height: 1, type: 'video', fileName: file.name },
      ],
    });

  const fileAt = vi.fn<(uri: string) => File>().mockReturnValue(file);
  const [picked] = await pickLibraryMedia(openLibrary, fileAt);

  expect(openLibrary).toHaveBeenCalledWith(
    expect.objectContaining({ mediaTypes: ['images', 'videos'] }),
  );
  expect(fileAt).toHaveBeenCalledWith(uri);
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
    assets: [
      {
        uri: 'blob:recording',
        name: file.name,
        lastModified: file.lastModified,
        file,
      },
    ],
  });

  const [picked] = await pickFiles(openFiles, unusedFileAt);

  expect(picked).toMatchObject({
    file,
    attachment: { name: file.name, mimeType: 'video/mp4', bytes: file.size },
  });
  expect(picked?.attachment.preview).toBeUndefined();
});
