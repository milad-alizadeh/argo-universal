import { expect, it } from 'vitest';
import {
  escapeRegex,
  ownerOf,
  socketFolderFor,
  socketIn,
} from './companion-socket';

// macOS holds fewer than 104 bytes in a socket path.
const sunPathLimit = 104;

const udid = '7C87E397-03E1-46D2-9DD6-531A5C4E4122';

// The base is fixed, so a long TMPDIR cannot lengthen it; the pid is at its widest here.
it('keeps the socket path under the macOS limit for a 36-character udid', () => {
  expect(socketIn(socketFolderFor(udid, 4_194_304)).length).toBeLessThan(
    sunPathLimit,
  );
});

it('gives every start a folder of its own', () => {
  expect(socketFolderFor(udid)).not.toBe(socketFolderFor(udid));
});

it('names the Server that owns a folder, and no other name', () => {
  const folder = socketFolderFor(udid, 1234).split('/').at(-1) ?? '';

  expect(ownerOf(folder)).toBe(1234);
  expect(ownerOf('someone-elses')).toBeUndefined();
});

it('escapes regular expression characters in a path', () => {
  expect(new RegExp(escapeRegex('a/b.c+d(1)')).test('a/b.c+d(1)')).toBe(true);
  expect(new RegExp(escapeRegex('a/b.c')).test('a/bXc')).toBe(false);
});
