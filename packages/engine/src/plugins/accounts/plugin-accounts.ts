import { randomUUID } from 'node:crypto';
import type { PluginManifest } from '@repo/contracts/plugins';
import {
  PluginAccount,
  PluginAccountGrant,
  type AccountChoice,
} from '@repo/contracts/plugins/accounts';
import type { Database } from '@repo/db';
import { pluginAccount, pluginAccountGrant } from '@repo/db/schema';
import { eq } from 'drizzle-orm';
import {
  writeDatabaseJobAndWaitForCommit,
  type WriterActorRef,
} from '../../storage';
import {
  pluginSecretService,
  type SecretStore,
} from '../services/secret-store';
import { AccountJob, type AccountChange } from './account-job';
import {
  chosenAccount,
  ownAccount,
  projectChoice,
  requireAccount,
  requireChoice,
  sameAccount,
} from './account-records';

type Dependencies = {
  database: Database;
  databaseWriter: WriterActorRef;
  secretStore: SecretStore;
  manifest: (pluginId: string) => Promise<PluginManifest>;
  firstParty: (pluginId: string) => Promise<boolean>;
  // Where each Account added or removed is written with its cause; never a token.
  log: (line: string) => void;
};

// Durable inventory and Grants. Tokens remain in the providing Plugin's secret store namespace.
export class PluginAccounts {
  constructor(private readonly deps: Dependencies) {}

  list(): PluginAccount[] {
    return this.deps.database
      .select()
      .from(pluginAccount)
      .all()
      .map((row) => PluginAccount.parse(row));
  }

  grants(id?: string): PluginAccountGrant[] {
    return this.deps.database
      .select()
      .from(pluginAccountGrant)
      .where(id === undefined ? undefined : eq(pluginAccountGrant.account, id))
      .all()
      .map((row) => PluginAccountGrant.parse(row));
  }

  async requireProvider(pluginId: string, host: string): Promise<void> {
    const manifest = await this.deps.manifest(pluginId);

    if (
      !manifest.contributes.accounts?.some((account) => account.host === host)
    )
      throw new Error(
        `Plugin ${pluginId} does not provide Accounts for ${host}`,
      );
  }

  async add(pluginId: string, host: string, label: string): Promise<string> {
    await this.requireProvider(pluginId, host);
    const fields = { host, label, providedBy: pluginId };

    const minted = randomUUID();

    await this.write({ action: 'add', account: { id: minted, ...fields } });

    const account = sameAccount(this.deps.database, fields);

    if (!account) throw new Error('Account is unavailable');
    this.deps.log(
      account.id === minted
        ? `Account ${account.id} for ${host} added by Plugin ${pluginId}: signed in`
        : `Account ${account.id} for ${host} kept by Plugin ${pluginId}: signed in again`,
    );

    return account.id;
  }

  // The Project's Account; with no Project, the one its own Plugin provides for the host (ADR-0036).
  async get(
    host: string,
    projectId?: string,
    pluginId?: string,
  ): Promise<PluginAccount | null> {
    const accounts = this.list().filter((account) => account.host === host);

    if (!projectId) return ownAccount(accounts, pluginId);

    const chosen = projectChoice(this.deps.database, { host, projectId });

    if (chosen) return chosenAccount(accounts, chosen.account);

    return this.chooseOnly(accounts, projectId);
  }

  private async chooseOnly(
    accounts: PluginAccount[],
    projectId: string,
  ): Promise<PluginAccount | null> {
    if (accounts.length !== 1) return null;
    const [only] = accounts;

    if (!only) return null;
    await this.choose({ host: only.host, projectId, account: only.id });

    return only;
  }

  async choose(choice: AccountChoice): Promise<void> {
    requireChoice(this.deps.database, choice);
    await this.write({ action: 'choose', ...choice });
  }

  async allowed(account: PluginAccount, plugin: string): Promise<boolean> {
    const grant = this.grants(account.id).find((row) => row.plugin === plugin);

    if (grant) return grant.allowed;

    if (!(await this.deps.firstParty(plugin))) return false;
    await this.write({
      action: 'defaultGrant',
      grant: { host: account.host, account: account.id, plugin, allowed: true },
    });

    return this.grants(account.id).some(
      (row) => row.plugin === plugin && row.allowed,
    );
  }

  async grant(grant: PluginAccountGrant): Promise<void> {
    await this.deps.manifest(grant.plugin);
    requireAccount(this.deps.database, grant.host, grant.account);
    await this.write({ action: 'grant', grant });
  }

  async signOut(id: string): Promise<void> {
    const account = this.list().find((row) => row.id === id);

    if (!account) return;
    await this.deps.secretStore.delete(
      pluginSecretService(account.providedBy),
      id,
    );
    await this.write({ action: 'signOut', id });
    this.deps.log(
      `Account ${id} for ${account.host} from Plugin ${account.providedBy} removed: signed out`,
    );
  }

  private write(change: AccountChange): Promise<void> {
    return writeDatabaseJobAndWaitForCommit(
      this.deps.databaseWriter,
      new AccountJob(change),
      true,
    );
  }
}
