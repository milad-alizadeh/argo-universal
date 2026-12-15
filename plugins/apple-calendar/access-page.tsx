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

// What macOS says of Argo's access, as argo-eventkit names it; `unanswered` is a prompt nobody answered in time.
const statuses = [
  'fullAccess',
  'notDetermined',
  'unanswered',
  'writeOnly',
  'denied',
  'restricted',
] as const;

type Status = (typeof statuses)[number];

type Statuses = { events: Status; reminders: Status };

type Access =
  | ({ kind: 'read'; attributed: boolean } & Statuses)
  | { kind: 'failed'; reason: string };

type Shown = {
  value: string;
  dot: 'success' | 'neutral' | 'warning' | 'danger';
};

const shown: Record<Status, Shown> = {
  fullAccess: { value: 'Allowed', dot: 'success' },
  notDetermined: { value: 'Not asked yet', dot: 'neutral' },
  unanswered: { value: 'Not answered', dot: 'neutral' },
  writeOnly: { value: 'Add only', dot: 'warning' },
  denied: { value: 'Not allowed', dot: 'danger' },
  restricted: { value: 'Not allowed', dot: 'danger' },
};

const isStatus = (value: Json | undefined): value is Status =>
  statuses.some((status) => status === value);

// One status from argo-eventkit's `access.status` answer; one it does not name counts as refused.
function statusOf(answer: Json, key: keyof Statuses): Status {
  if (typeof answer !== 'object' || answer === null || Array.isArray(answer))
    return 'denied';

  const status = answer[key];

  return isStatus(status) ? status : 'denied';
}

// Whether macOS holds Argo.app responsible for the helper, as it does only while the app that started the Server runs.
function attributedOf(answer: Json): boolean {
  if (typeof answer !== 'object' || answer === null || Array.isArray(answer))
    return true;

  return answer.attributed !== false;
}

async function readAccess(argo: Argo): Promise<Access> {
  try {
    const answer = await eventKit(argo, 'access.status');

    return {
      kind: 'read',
      attributed: attributedOf(answer),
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

const restartFromApp =
  "Argo's Server is running without the Argo app, so macOS will not let it use Calendar or Reminders. Quit the Server and start it again from the Argo app.";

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

const both = ({ events, reminders }: Statuses): Status[] => [events, reminders];

const unasked = (access: Statuses): boolean =>
  both(access).some(
    (status) => status === 'notDetermined' || status === 'unanswered',
  );

function footer(access: Statuses): string {
  if (both(access).every((status) => status === 'fullAccess'))
    return 'Agents can read and change your calendars and reminders. Changes reach your iPhone through iCloud.';

  if (unasked(access))
    return 'Connect asks macOS once. Keep the Argo app open while you answer.';

  return 'Allow Argo in System Settings › Privacy & Security › Calendars and Reminders, with the Argo app open.';
}

function Read({ access, to }: { access: Statuses; to: PageTo }): JSX.Element {
  return (
    <Stack direction="column" gap={3}>
      <FieldGroup>
        <FieldGroup.Section title="Access on this Mac" footer={footer(access)}>
          <FieldGroup.Value
            title="Calendar"
            leading="calendar"
            {...shown[access.events]}
          />
          <FieldGroup.Value
            title="Reminders"
            leading="checklist"
            {...shown[access.reminders]}
          />
        </FieldGroup.Section>
      </FieldGroup>
      {unasked(access) ? (
        <Button
          label="Connect"
          variant="primary"
          onPress={to.run('connect', {})}
        />
      ) : null}
    </Stack>
  );
}

function body(access: Access, to: PageTo): JSX.Element {
  if (access.kind === 'failed')
    return <Failed reason={access.reason} to={to} />;

  if (!access.attributed) return <Failed reason={restartFromApp} to={to} />;

  return <Read access={access} to={to} />;
}

// Shows what macOS allows Argo, and offers Connect, the one call that makes macOS ask.
export function defineAccessPage(argo: Argo): void {
  argo.pages.define('/', {
    load: () => readAccess(argo),
    render: (access, to) => (
      <Screen title="Apple Calendar">{body(access, to)}</Screen>
    ),
  });
}
