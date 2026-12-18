import { describe, expect, it } from 'vitest';
import { readSessionRequest, sessionRequestFolder } from './session-request';

const id = '6F9619FF-8B86-D011-B42D-00CF4FC964FF';

describe('a Start Session request the App Shortcut left for New Session', () => {
  it('reads its Prompt, Project and files', () => {
    expect(
      readSessionRequest(
        JSON.stringify({
          prompt: 'The Save button does nothing',
          project: 'argo-universal',
          files: [
            { name: '1-Screen Recording.mov', mimeType: 'video/quicktime' },
          ],
        }),
      ),
    ).toEqual({
      prompt: 'The Save button does nothing',
      project: 'argo-universal',
      files: [{ name: '1-Screen Recording.mov', mimeType: 'video/quicktime' }],
    });
  });

  it('names no Project when the Shortcut gave a blank one', () => {
    expect(
      readSessionRequest(
        JSON.stringify({ prompt: 'Fix it', project: '  ', files: [] }),
      ),
    ).toEqual({ prompt: 'Fix it', project: undefined, files: [] });
  });

  it('refuses a request with no Prompt to send', () => {
    expect(
      readSessionRequest(JSON.stringify({ prompt: ' ', files: [] })),
    ).toBeUndefined();
  });

  it('refuses a file that would sit outside its request folder', () => {
    expect(
      readSessionRequest(
        JSON.stringify({
          prompt: 'Fix it',
          files: [{ name: '../request.json' }],
        }),
      ),
    ).toBeUndefined();
  });

  it('refuses what is not a request', () => {
    expect(readSessionRequest('not json')).toBeUndefined();
  });

  it('finds the request folder only for an id the App Shortcut makes', () => {
    expect(sessionRequestFolder(id)).toBe(`session-requests/${id}`);
    expect(sessionRequestFolder('../../Documents')).toBeUndefined();
  });
});
