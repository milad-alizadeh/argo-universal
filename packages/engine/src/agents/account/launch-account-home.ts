import {
  currentAccountHome,
  defaultAccountHome,
  onCurrentAccount,
} from './account-home';
import { accountHomeOfTranscript } from './account-stores';
import { bringDefaultTranscript } from './default-transcript';

// The account directory a Session is pinned to, or the Agent's own default; else its transcript, to find one.
export type SessionAccount = { home?: string; transcript?: string };

/*
 * The account directory a launch uses: the Session's own, else the one that holds its transcript, else the
 * one new Sessions use. A Session never moves to another account by itself (ADR-0080).
 */
export async function launchAccountHome(
  home: string,
  agent: string,
  account: SessionAccount = {},
): Promise<string> {
  const found = account.home
    ? await pinnedHome(home, agent, { ...account, home: account.home })
    : await unpinnedHome(home, agent, account.transcript);

  return found ?? currentAccountHome(home, agent);
}

// Signed in to the same account again, the Session uses the newer sign-in: it is still its own account.
const pinnedHome = async (
  home: string,
  agent: string,
  pinned: SessionAccount & { home: string },
): Promise<string | undefined> => {
  // The terminal program may have signed the default directory out or in to another account since, so its transcript names the account.
  const brought =
    pinned.home === defaultAccountHome && pinned.transcript
      ? await bringDefaultTranscript(home, agent, pinned.transcript)
      : undefined;

  if (brought) return brought;

  return (await onCurrentAccount(home, agent, pinned.home))
    ? undefined
    : pinned.home;
};

// A Session made before Sessions kept their account is on the one whose store, or default directory, holds its transcript.
const unpinnedHome = async (
  home: string,
  agent: string,
  transcript: string | undefined,
): Promise<string | undefined> => {
  if (!transcript) return undefined;

  // Read first: the default directory's transcript may have grown since the split copied it to a store.
  const brought = await bringDefaultTranscript(home, agent, transcript);

  if (brought && brought !== defaultAccountHome) return brought;

  return (await accountHomeOfTranscript(home, agent, transcript)) ?? brought;
};
