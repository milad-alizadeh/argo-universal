import { Button } from '@repo/kit/primitives/actions/button';
import { ListSection } from '@repo/kit/primitives/lists/list';
import { ListItem } from '@repo/kit/primitives/lists/list-item';
import { Menu, type MenuAction } from '@repo/kit/primitives/overlays/menu';
import { useEffect, type JSX } from 'react';
import { View } from 'react-native';
import {
  nearlyFullPercent,
  type ComposerStatusProps,
  type UsageLimit,
} from '../../utils/status';
import { ComposerPopover } from '../composer-popover/composer-popover';
import { createStatusControlTrigger } from './status-control-trigger';
import { Meter } from './status-meter';
import { phoneSheet, StatusSheetList } from './status-surface';
import { StatusText } from './status-text';

type Usage = NonNullable<ComposerStatusProps['usage']>;

type Close = (after?: () => void) => void;

interface ContentProps {
  usage: Usage;
  close: Close;
}

interface UsageProps {
  usage: NonNullable<ComposerStatusProps['usage']>;
  disabled: boolean;
  wide: boolean;
}

function UsageLimitValues({ limit }: { limit: UsageLimit }): JSX.Element {
  return (
    <View className="flex-row justify-between">
      <StatusText role="body" className="select-none">
        {limit.label}
      </StatusText>
      <StatusText role="body" className="select-none">
        {limit.usedPercent}%
      </StatusText>
    </View>
  );
}

// A limit's meter fills in red once it is nearly spent, as the Context ring turns red.
function UsageMeter({ limit }: { limit: UsageLimit }): JSX.Element {
  return (
    <Meter
      percent={limit.usedPercent}
      nearEnd={limit.usedPercent > nearlyFullPercent}
    />
  );
}

function UsageLimitRow({ limit }: { limit: UsageLimit }): JSX.Element {
  return (
    <View className="px-4 py-3 gap-1.5">
      <UsageLimitValues limit={limit} />
      <UsageMeter limit={limit} />
      {limit.resets && (
        <StatusText role="secondary" className="select-none">
          {limit.resets}
        </StatusText>
      )}
    </View>
  );
}

const manageLabel = 'Manage';

const signInWithAnotherAccountLabel = 'Sign in with another account';

type UsageAccount = NonNullable<Usage['account']>;

const manageActions = (account: UsageAccount, close: Close): MenuAction[] => {
  const signIn = account.onSignInWithAnotherAccount;

  return [
    { label: 'Account', onPress: () => close(account.onManage) },
    ...(signIn
      ? [
          {
            label: signInWithAnotherAccountLabel,
            onPress: () => close(signIn),
          },
        ]
      : []),
  ];
};

function UsageManageMenu({
  account,
  close,
}: {
  account: UsageAccount;
  close: Close;
}): JSX.Element {
  return (
    <Menu
      accessibilityLabel={manageLabel}
      align="end"
      trigger={manageLabel}
      actions={manageActions(account, close)}
    />
  );
}

// Which account the limits count against, its plan beneath. Manage waits until the detail has closed.
function UsageAccountLine({
  account,
  close,
}: {
  account: NonNullable<Usage['account']>;
  close: Close;
}): JSX.Element {
  return (
    <View className="gap-0.5">
      {/* Manage shares the name's line; the plan runs beneath both. */}
      <View className="flex-row items-center justify-between gap-3">
        <StatusText role="body" className="select-none shrink">
          {account.name}
        </StatusText>
        {/* A control label is body-sized; the margin takes back its padding so it ends on the percents' edge. */}
        <View className="-mr-1 -my-0.5">
          <UsageManageMenu account={account} close={close} />
        </View>
      </View>
      {account.plan && (
        <StatusText role="secondary" className="select-none">
          {account.plan}
        </StatusText>
      )}
    </View>
  );
}

function UsageHeading({ usage, close }: ContentProps): JSX.Element {
  return (
    <View className="px-4 gap-3 pb-3">
      <StatusText role={'heading'} className="select-none">
        Usage
      </StatusText>
      {usage.account && (
        <UsageAccountLine account={usage.account} close={close} />
      )}
    </View>
  );
}

// A phone's sheet: its page header already reads "Usage", and the limits sit in one grouped card, as Settings' rows.
function UsageSheetContent({ usage, close }: ContentProps): JSX.Element {
  return (
    <StatusSheetList>
      {usage.account && usageAccountSection(usage.account, close)}
      <ListSection>{usage.limits.map(usageLimitItem)}</ListSection>
      {usage.onHandoff && (
        <ListSection>
          <ListItem
            title={handoffLabel}
            onPress={() => close(usage.onHandoff)}
          />
        </ListSection>
      )}
    </StatusSheetList>
  );
}

const usageAccountSection = (
  account: NonNullable<Usage['account']>,
  close: Close,
): JSX.Element => (
  <ListSection>
    <ListItem
      title={account.name}
      subtitle={account.plan}
      trailingAccessories={<UsageManageMenu account={account} close={close} />}
    />
  </ListSection>
);

function usageLimitItem(limit: UsageLimit): JSX.Element {
  return (
    <ListItem
      key={limit.label}
      title={limit.label}
      value={`${limit.usedPercent}%`}
      subtitle={limit.resets}
      control={<UsageMeter limit={limit} />}
    />
  );
}

const handoffLabel = 'Handoff to another Agent…';

// Continues the Session on another Agent, once the popover has closed, as Manage does.
function UsageHandoff({
  onHandoff,
  close,
}: {
  onHandoff: () => void;
  close: Close;
}): JSX.Element {
  return (
    <View className="mt-1 border-t border-hairline px-2 pt-2">
      <Button
        variant="text"
        size="sm"
        label={handoffLabel}
        onPress={() => close(onHandoff)}
      />
    </View>
  );
}

// The detail mounts as the popover or sheet opens, so each opening asks once for a fresh reading.
function useRefreshOnOpen({ onOpen }: UsageProps['usage']): void {
  useEffect(() => {
    onOpen?.();
  }, [onOpen]);
}

// The plus sheet's Usage page: the phone sheet's limits, asking for a fresh reading as it opens.
export function UsageSheetPage({ usage, close }: ContentProps): JSX.Element {
  useRefreshOnOpen(usage);

  return (
    <View className="native:flex-1">
      <UsageSheetContent usage={usage} close={close} />
    </View>
  );
}

function UsageContent({ usage, close }: ContentProps): JSX.Element {
  useRefreshOnOpen(usage);

  if (phoneSheet) return <UsageSheetContent usage={usage} close={close} />;

  return (
    <View className="pt-1 wide:pt-3">
      <UsageHeading usage={usage} close={close} />
      {usage.limits.map((limit) => (
        <UsageLimitRow key={limit.label} limit={limit} />
      ))}
      {usage.onHandoff && (
        <UsageHandoff onHandoff={usage.onHandoff} close={close} />
      )}
    </View>
  );
}

function createUsageTrigger(props: UsageProps): JSX.Element {
  return createStatusControlTrigger({
    ...props,
    label: 'Usage',
    icon: 'usage',
    detail: `${props.usage.limits[0]?.usedPercent}%`,
  });
}

export function UsageControl(props: UsageProps): JSX.Element {
  return (
    <ComposerPopover
      label="Usage"
      width={320}
      listContent={phoneSheet}
      trigger={createUsageTrigger(props)}
    >
      {(close) => <UsageContent usage={props.usage} close={close} />}
    </ComposerPopover>
  );
}
