import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import { Screen } from '@repo/kit/primitives/scaffolds/screen';
import type * as React from 'react';
import { useDeviceNotifications } from '#features/notifications';

export function NotificationsDetailScreen(): React.JSX.Element {
  const device = useDeviceNotifications();
  const settings = device?.settings;
  const delivery = device?.delivery.kind;

  return (
    <Screen title="Notifications">
      <FieldGroup>
        <FieldGroup.Section footer="Argo shows Sessions that need attention even when system notifications are off.">
          {settings ? (
            <FieldGroup.Toggle
              title="System notifications"
              value={settings.enabled ?? false}
              disabled={settings.busy || settings.enabled === undefined}
              onValueChange={settings.choose}
            />
          ) : null}
          <FieldGroup.Value
            title="System permission"
            value={settings?.permission ?? 'Unavailable'}
          />
          {(delivery === 'push-unavailable' ||
            delivery === 'desktop-unavailable') && (
            <FieldGroup.Value
              title={
                delivery === 'push-unavailable'
                  ? 'Push delivery'
                  : 'Desktop delivery'
              }
              value="Unavailable"
            />
          )}
          {settings?.openSystemSettings &&
          (settings.permission === 'Blocked' ||
            settings.permission === 'Unavailable') ? (
            <FieldGroup.Link
              title="Open system settings"
              onPress={settings.openSystemSettings}
            />
          ) : null}
        </FieldGroup.Section>
      </FieldGroup>
    </Screen>
  );
}
