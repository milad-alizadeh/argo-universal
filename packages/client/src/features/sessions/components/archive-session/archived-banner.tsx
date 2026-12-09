import { Icon } from '@repo/kit/primitives/content/icon';
import { Text, TextClassContext } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { Pressable, View } from 'react-native';

export const archivedBannerText = 'Archived · read-only';

export const restoringCheckoutText = 'Restoring Checkout…';

export interface ArchivedBannerProps {
  restoring?: boolean;
  onUnarchive?: () => void;
}

export function ArchivedBanner({
  restoring = false,
  onUnarchive,
}: ArchivedBannerProps): React.JSX.Element {
  return (
    <View className="h-12 w-full flex-row items-center gap-2 rounded-2xl bg-muted pl-4 pr-2">
      {restoring ? (
        <View className="size-4 rounded-md border border-muted-foreground" />
      ) : (
        <Icon name="archivebox" size="sm" tone="muted" />
      )}
      <View className="min-w-0 flex-1">
        <Text role="body" tone="muted">
          {restoring ? restoringCheckoutText : archivedBannerText}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Unarchive"
        accessibilityState={{ disabled: restoring }}
        disabled={restoring}
        onPress={onUnarchive}
        className={
          restoring
            ? 'h-8 items-center justify-center rounded-lg bg-pressed px-3.5'
            : 'h-8 items-center justify-center rounded-lg bg-primary px-3.5'
        }
      >
        <TextClassContext.Provider
          value={restoring ? undefined : 'text-primary-foreground'}
        >
          <Text role="control" dimmed={restoring}>
            Unarchive
          </Text>
        </TextClassContext.Provider>
      </Pressable>
    </View>
  );
}
