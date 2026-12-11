import type { Dispatch } from 'react';
import { Platform } from 'react-native';
import type { DroppedFiles } from '#lib/product/file-drop/file-drop-pane';
import type {
  AttachmentDraftEvent,
  PickedAttachment,
} from '../utils/attachment-draft';
import {
  droppedFiles,
  pickCamera,
  pickFiles,
  pickLibraryMedia,
} from './pick-attachments';

let selectionFailures = 0;

function selectionFailureKey(): string {
  selectionFailures += 1;

  return `attachment-selection:${selectionFailures}`;
}

export interface PickActions {
  attachCamera?: () => void;
  attachImages: () => Promise<void>;
  attachFiles: () => Promise<void>;
  attachDroppedFiles: (dropped: DroppedFiles) => Promise<void>;
}

export function pickActions(
  dispatch: Dispatch<AttachmentDraftEvent>,
): PickActions {
  return {
    attachCamera:
      Platform.OS === 'ios' && !Platform.isPad
        ? () => void attach(pickCamera, dispatch)
        : undefined,
    attachImages: () => attach(pickLibraryMedia, dispatch),
    attachFiles: () => attach(pickFiles, dispatch),
    attachDroppedFiles: (dropped) => attachDropped(dropped, dispatch),
  };
}

async function attach(
  pick: () => Promise<PickedAttachment[]>,
  dispatch: Dispatch<AttachmentDraftEvent>,
): Promise<void> {
  try {
    dispatch({ type: 'picked', picked: await pick() });
  } catch {
    dispatch({ type: 'pickFailed', key: selectionFailureKey() });
  }
}

async function attachDropped(
  { files, folders }: DroppedFiles,
  dispatch: Dispatch<AttachmentDraftEvent>,
): Promise<void> {
  if (files.length > 0) await attach(() => droppedFiles(files), dispatch);

  if (folders > 0)
    dispatch({ type: 'folderDropped', key: selectionFailureKey() });
}
