// How the Changes name git's refs: local branches, remote-tracking refs and the remote a ref belongs to.
export const headsPrefix = 'refs/heads/';

export const remotesPrefix = 'refs/remotes/';

export const defaultRemote = 'origin';

// The remote a remote-tracking ref belongs to, such as `origin` for `refs/remotes/origin/main`.
export function remoteOf(ref: string | null | undefined): string | undefined {
  if (!ref?.startsWith(remotesPrefix)) return undefined;

  return ref.slice(remotesPrefix.length).split('/')[0];
}

// A full ref as git's short name: `main` for `refs/heads/main`, `origin/main` for `refs/remotes/origin/main`.
export const refName = (ref: string): string =>
  ref.slice(
    ref.startsWith(headsPrefix) ? headsPrefix.length : remotesPrefix.length,
  );

// A branch as a full ref: a full ref as given, a bare name as its local branch.
export const asRef = (branch: string): string =>
  branch.startsWith('refs/') ? branch : `${headsPrefix}${branch}`;
