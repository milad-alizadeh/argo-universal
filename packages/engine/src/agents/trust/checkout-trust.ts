import { homedir } from 'node:os';
import { vendorRegistryIds } from '../vendor';
import { isCursorFolderTrusted, trustCursorFolder } from './cursor-trust';

export type CheckoutTrustInput = {
  agent: string;
  projectPath: string;
  checkoutPath: string;
  home?: string;
};

/*
 * A worktree lives outside the Project, so Cursor does not carry the Project's trust to it;
 * Argo writes the Checkout's own record before the Agent opens it instead.
 */
async function writeInheritedTrust(input: CheckoutTrustInput): Promise<void> {
  const home = input.home ?? homedir();

  if (input.checkoutPath === input.projectPath) return;

  if (await isCursorFolderTrusted(input.checkoutPath, home)) return;

  if (await isCursorFolderTrusted(input.projectPath, home))
    await trustCursorFolder(input.checkoutPath, home, input.projectPath);
}

/*
 * Trusts the Checkout a Session is about to open in, when the owner already trusts the folder it came from.
 * Only Cursor refuses a folder it has no record of (Folder trust, `GLOSSARY.md`), so only Cursor gets a record.
 * A record Argo cannot write leaves the Session to the Agent, which asks the owner through the Trust callout:
 * no Session fails to start over a folder Argo was only saving the owner a press on.
 */
export async function inheritCheckoutTrust(
  input: CheckoutTrustInput,
): Promise<void> {
  if (input.agent !== vendorRegistryIds.cursor) return;

  try {
    await writeInheritedTrust(input);
  } catch {
    return;
  }
}
