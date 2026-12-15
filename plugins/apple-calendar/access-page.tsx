import {
  Button,
  Callout,
  FieldGroup,
  Screen,
  Stack,
  type Argo,
  type PageTo,
} from '@argo/plugin-kit';
import type { JSX } from '@argo/plugin-kit/jsx-runtime';
import { eventKit, type Json } from './eventkit';

type Access =
  | { kind: 'read'; events: string; reminders: string }
  | { kind: 'failed'; reason: string };

type Shown = {
  value: string;
  dot: 'success' | 'neutral' | 'warning' | 'danger';
};

// What macOS's answer means to the person.
const shown = (status: string): Shown => {
  switch (status) {
    case 'fullAccess':
      return { value: 'Allowed', dot: 'success' };
    case 'notDetermined':
      return { value: 'Not asked yet', dot: 'neutral' };
    case 'unanswered':
      return { value: 'Not answered', dot: 'neutral' };
    case 'writeOnly':
      return { value: 'Add only', dot: 'warning' };
    default:
      return { value: 'Not allowed', dot: 'danger' };
  }
};

// One status from argo-eventkit's `access.status` answer.
function statusOf(answer: Json, key: 'events' | 'reminders'): string {
  if (typeof answer !== 'object' || answer === null || Array.isArray(answer))
    return 'unknown';

  const status = answer[key];

  return typeof status === 'string' ? status : 'unknown';
}

async function readAccess(argo: Argo): Promise<Access> {
  try {
    const answer = await eventKit(argo, 'access.status');

    return {
      kind: 'read',
      events: statusOf(answer, 'events'),
      reminders: statusOf(answer, 'reminders'),
    };
  } catch (error) {
    return {
      kind: 'failed',
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

function Failed({ reason, to }: { reason: string; to: PageTo }): JSX.Element {
  return (
    <Stack direction="column" gap={3}>
      <Callout
        tone="danger"
        title="Calendar and Reminders are unavailable"
        description={reason}
      />
      <Button label="Try again" onPress={to.set({})} />
    </Stack>
  );
}

function footer(events: string, reminders: string): string {
  const statuses = [events, reminders];

  if (statuses.every((status) => status === 'fullAccess'))
    return 'Agents can read and change your calendars and reminders. Changes reach your iPhone through iCloud.';

  if (
    statuses.some(
      (status) => status === 'notDetermined' || status === 'unanswered',
    )
  )
    return 'Connect asks macOS once. Keep the Argo app open while you answer.';

  return 'Allow Argo in System Settings › Privacy & Security › Calendars and Reminders, with the Argo app open.';
}

function Read({
  events,
  reminders,
  to,
}: {
  events: string;
  reminders: string;
  to: PageTo;
}): JSX.Element {
  const asking = [events, reminders].some(
    (status) => status === 'notDetermined' || status === 'unanswered',
  );

  return (
    <Stack direction="column" gap={3}>
      <FieldGroup>
        <FieldGroup.Section
          title="Access on this Mac"
          footer={footer(events, reminders)}
        >
          <FieldGroup.Value
            title="Calendar"
            leading="calendar"
            {...shown(events)}
          />
          <FieldGroup.Value
            title="Reminders"
            leading="checklist"
            {...shown(reminders)}
          />
        </FieldGroup.Section>
      </FieldGroup>
      {asking ? (
        <Button
          label="Connect"
          variant="primary"
          onPress={to.run('connect', {})}
        />
      ) : null}
    </Stack>
  );
}

// Shows what macOS allows Argo, and offers Connect, the one call that makes macOS ask.
export function defineAccessPage(argo: Argo): void {
  argo.pages.define('/', {
    load: () => readAccess(argo),
    render: (access, to) => (
      <Screen title="Apple Calendar">
        {access.kind === 'failed' ? (
          <Failed reason={access.reason} to={to} />
        ) : (
          <Read events={access.events} reminders={access.reminders} to={to} />
        )}
      </Screen>
    ),
  });
}
