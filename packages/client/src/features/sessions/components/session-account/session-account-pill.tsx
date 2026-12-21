import type { EarlierAccount } from '@repo/contracts';
import { Pill } from '@repo/kit/primitives/status/pill';
import type { ReactElement } from 'react';
import { View } from 'react-native';

export interface SessionAccountPillProps {
  // The account the Session stays on; its name is null when Argo cannot read it.
  account: EarlierAccount;
}

export const sessionAccountText = ({ name }: EarlierAccount): string =>
  name ? `On ${name}` : 'On an earlier account';

/*
 * A Session stays on the account it started on (ADR-0080). Once the Agent is signed in to another, the Pill above the
 * Composer names the Session's own account, so the person knows which account runs its next Turn.
 */
export function SessionAccountPill({
  account,
}: SessionAccountPillProps): ReactElement {
  return (
    <View className="w-full pb-2">
      <Pill text={sessionAccountText(account)} tone="muted" />
    </View>
  );
}
