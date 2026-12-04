import type {
  SessionArchiveInput,
  SessionArchiveOutput,
} from '@repo/contracts';
import { TRPCError } from '@trpc/server';
import type { Sessions } from '../sessions';

export class OperationArchive {
  public constructor(private readonly sessions: Sessions['archives']) {}

  public readonly app = async (
    input: SessionArchiveInput,
  ): Promise<SessionArchiveOutput> => {
    const confirmation = await this.checkoutConfirmation(input);

    if (confirmation) return { checkoutConfirmation: confirmation };

    return input.inspectCheckout
      ? {}
      : this.sessions.archive(input.sessionId, input.checkoutApproval);
  };

  private async checkoutConfirmation(
    input: SessionArchiveInput,
  ): Promise<SessionArchiveOutput['checkoutConfirmation']> {
    const risk = await this.sessions.inspect(input.sessionId);

    if (risk.kind !== 'loss') return undefined;

    if (matchesApproval(input, risk.fingerprint)) return undefined;

    return { fingerprint: risk.fingerprint, reason: risk.reason };
  }

  public forSession(
    sessionId: string,
  ): (input: SessionArchiveInput) => Promise<SessionArchiveOutput> {
    return (input) => {
      requireNonAppArchiveInput(input);

      return input.sessionId === sessionId
        ? this.sessions.archiveOwn(sessionId)
        : this.sessions.archive(input.sessionId);
    };
  }
}

export function requireNonAppArchiveInput(input: SessionArchiveInput): void {
  if (input.inspectCheckout || input.checkoutApproval)
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Checkout confirmation requires an authenticated App action',
    });
}

const matchesApproval = (
  input: SessionArchiveInput,
  fingerprint: string,
): boolean => input.checkoutApproval === fingerprint && !input.inspectCheckout;
