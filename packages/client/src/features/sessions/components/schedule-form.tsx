import { Button } from '@repo/kit/primitives/actions/button';
import { Text } from '@repo/kit/primitives/content/text';
import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import {
  Dialog,
  DialogCancel,
  DialogFooter,
  DialogForm,
} from '@repo/kit/primitives/overlays/dialog';
import { useState, type ReactElement } from 'react';
import type { ScheduleControls } from '../hooks/use-schedules';
import {
  type Cadence,
  changesOf,
  createOf,
  draftOf,
  futureTime,
  localTime,
  oneDay,
  type Schedule,
  type ScheduleDraft,
} from './schedule-draft';

const cadences = [
  { value: 'once', label: 'Once' },
  { value: 'interval', label: 'Interval' },
];

interface SaveFollowUp {
  error: string | undefined;
  save: (apply: () => Promise<void>) => void;
}

function useSave(close: () => void): SaveFollowUp {
  const [error, setError] = useState<string>();

  async function save(apply: () => Promise<void>): Promise<void> {
    try {
      setError(undefined);
      await apply();
      close();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Could not save Schedule',
      );
    }
  }

  return { error, save: (apply): void => void save(apply) };
}

function ScheduleFooter({
  error,
  label,
  disabled,
  onPress,
}: {
  error: string | undefined;
  label: string;
  disabled: boolean;
  onPress: () => void;
}): ReactElement {
  return (
    <>
      {error ? (
        <Text accessibilityRole="alert" role="secondary" tone="danger">
          {error}
        </Text>
      ) : null}
      <DialogFooter>
        <DialogCancel label="Cancel" />
        <Button label={label} disabled={disabled} onPress={onPress} />
      </DialogFooter>
    </>
  );
}

type EditorProps = { controls: ScheduleControls; close: () => void };

function cadenceOf(value: string): Cadence {
  return value === 'interval' ? 'interval' : 'once';
}

interface DraftFields {
  draft: ScheduleDraft;
  set: (patch: Partial<ScheduleDraft>) => void;
  // The end time shown, which a new Interval takes from the Server until one is chosen.
  end: string | undefined;
  apply: () => Promise<void>;
}

// An edit starts from the saved Schedule and sends only what changed.
function useDraft(controls: ScheduleControls, item?: Schedule): DraftFields {
  const [saved] = useState(() => draftOf(item));
  const [draft, setDraft] = useState(saved);
  const [defaultEnd] = useState(() => localTime(Date.now() + oneDay));
  // A saved Interval with no end shows none, rather than one it does not have.
  const endless = item !== undefined && item.intervalSeconds !== null;

  return {
    draft,
    set: (patch) => setDraft((current) => ({ ...current, ...patch })),
    end: draft.end ?? (endless ? undefined : defaultEnd),
    apply: async () => {
      if (!item) return controls.create(createOf(draft));

      const changes = changesOf(item, saved, draft);

      if (Object.keys(changes).length > 0)
        await controls.edit(item.id, changes);
    },
  };
}

function ScheduleEditor({
  controls,
  item,
  close,
}: EditorProps & { item?: Schedule }): ReactElement {
  const { draft, set, end, apply } = useDraft(controls, item);
  const { error, save } = useSave(close);

  return (
    <DialogForm
      title={item ? 'Edit Schedule' : 'New Schedule'}
      size="md"
      footer={
        <ScheduleFooter
          error={error}
          label={item ? 'Save' : 'Schedule'}
          disabled={controls.disabled}
          onPress={() => save(apply)}
        />
      }
    >
      <FieldGroup.Section>
        <FieldGroup.TextField
          title="Prompt"
          value={draft.text}
          onChangeText={(text) => set({ text })}
          multiline
        />
        <FieldGroup.Picker
          title="Cadence"
          presentation="menu"
          options={cadences}
          value={draft.cadence}
          onValueChange={(value) => set({ cadence: cadenceOf(value) })}
        />
        <FollowUpTiming
          cadence={draft.cadence}
          once={draft.once}
          minutes={draft.minutes}
          end={end}
          onOnceChange={(once) => set({ once })}
          onMinutesChange={(minutes) => set({ minutes })}
          onEndChange={(end) => set({ end })}
        />
      </FieldGroup.Section>
    </DialogForm>
  );
}

interface FollowUpTimingProps {
  cadence: Cadence;
  once: string;
  minutes: string;
  end: string | undefined;
  onOnceChange: (value: string) => void;
  onMinutesChange: (value: string) => void;
  onEndChange: (value: string) => void;
}

function FollowUpTiming(props: FollowUpTimingProps): ReactElement {
  if (props.cadence === 'once') {
    return (
      <FieldGroup.DatePicker
        title="Run at"
        mode="datetime"
        value={props.once}
        onValueChange={props.onOnceChange}
      />
    );
  }

  return (
    <>
      <FieldGroup.TextField
        title="Every (minutes)"
        value={props.minutes}
        onChangeText={props.onMinutesChange}
        keyboardType="number-pad"
      />
      <FieldGroup.DatePicker
        title="Ends at"
        mode="datetime"
        value={props.end}
        onValueChange={props.onEndChange}
      />
    </>
  );
}

function EditEnd({
  item,
  controls,
  close,
}: EditorProps & { item: Schedule }): ReactElement {
  const [value, setValue] = useState(() =>
    localTime(item.endsAt ?? Date.now() + oneDay),
  );

  const { error, save } = useSave(close);

  const apply = (): Promise<void> =>
    controls.setEnd(item.id, futureTime(value, 'Choose a future end time'));

  return (
    <DialogForm
      title="Edit Schedule end"
      size="md"
      footer={
        <ScheduleFooter
          error={error}
          label="Save"
          disabled={controls.disabled}
          onPress={() => save(apply)}
        />
      }
    >
      <FieldGroup.Section>
        <FieldGroup.DatePicker
          title="Ends at"
          mode="datetime"
          value={value}
          onValueChange={setValue}
        />
      </FieldGroup.Section>
    </DialogForm>
  );
}

export function FollowUpEditor({
  controls,
}: {
  controls: ScheduleControls;
}): ReactElement {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        label="Add Schedule"
        size="xs"
        variant="text"
        icon="add"
        disabled={controls.disabled}
        onPress={() => setOpen(true)}
      />
      {open && (
        <ScheduleEditor controls={controls} close={() => setOpen(false)} />
      )}
    </Dialog>
  );
}

// A task Schedule's Prompt and cadence are edited in Scheduled; here only its end time changes.
export const EditSchedule = (
  props: EditorProps & { item: Schedule },
): ReactElement =>
  props.item.listed ? <EditEnd {...props} /> : <ScheduleEditor {...props} />;
