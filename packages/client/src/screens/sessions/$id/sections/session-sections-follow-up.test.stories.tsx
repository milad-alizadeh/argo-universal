import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fireEvent, screen, waitFor, within } from 'storybook/test';
import sections, {
  Schedules,
  SchedulesInspector,
} from './session-sections.stories';

const meta = {
  title: 'Tests/Screens/Sessions/Session/Sections/FollowUp',
  parameters: sections.parameters,
  render: sections.component,
  args: sections.args,
} satisfies Meta<typeof sections.component>;

export default meta;

type Story = StoryObj<typeof meta>;

const addFollowUp = 'Add Schedule';

const formTitle = 'New Schedule';

export const ValidatesFollowUp = {
  ...Schedules,
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ canvas, userEvent }): Promise<void> => {
    await userEvent.click(canvas.getByRole('button', { name: addFollowUp }));

    const form = await screen.findByRole('dialog', {
      name: formTitle,
    });

    const save = within(form).getByRole('button', { name: 'Schedule' });
    await settleOverlays(save);
    await expect(form).toBeVisible();
    await userEvent.click(save);
    await expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a Prompt',
    );
  },
} satisfies Story;

export const SchedulesAnInterval = {
  ...Schedules,
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ args, canvas, userEvent }): Promise<void> => {
    const prompt = 'Check the build';
    await userEvent.click(canvas.getByRole('button', { name: addFollowUp }));

    const form = within(await screen.findByRole('dialog', { name: formTitle }));

    await fireEvent.change(form.getByRole('textbox', { name: 'Prompt' }), {
      target: { value: prompt },
    });
    const cadence = form.getByRole('button', { name: /^Cadence/ });
    await settleOverlays(cadence);
    await userEvent.click(cadence);
    const interval = await screen.findByRole('option', { name: 'Interval' });
    await settleOverlays(interval);
    await userEvent.click(interval);

    const end = await form.findByLabelText('Ends at');
    const local = '2099-06-03T12:00';
    await fireEvent.change(end, { target: { value: local } });
    const save = form.getByRole('button', { name: 'Schedule' });
    await settleOverlays(save);
    await userEvent.click(save);

    await expect(args.content.schedules?.create).toHaveBeenCalledWith({
      prompt: [{ type: 'text', text: prompt }],
      intervalSeconds: 3600,
      endsAt: new Date(local).getTime(),
    });
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  },
} satisfies Story;

const savedPrompt = 'Check open pull requests';

type Canvas = Pick<ReturnType<typeof within>, 'findByRole'>;

type Press = { click: (element: Element) => Promise<void> };

// Presses one of a Schedule's icons and returns the dialog it opens.
async function openFromRow(
  canvas: Canvas,
  userEvent: Press,
  [action, title]: [action: string, title: string],
): Promise<ReturnType<typeof within>> {
  const row = await canvas.findByRole('group', { name: savedPrompt });
  await userEvent.click(within(row).getByRole('button', { name: action }));

  return within(await screen.findByRole('dialog', { name: title }));
}

async function saveForm(
  form: ReturnType<typeof within>,
  userEvent: Press,
): Promise<void> {
  const save = form.getByRole('button', { name: 'Save' });
  await settleOverlays(save);
  await userEvent.click(save);
}

const editSchedule = 'Edit Schedule';

export const EditsAnIntervalInPlace = {
  ...SchedulesInspector,
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ args, canvas, userEvent }): Promise<void> => {
    const form = await openFromRow(canvas, userEvent, [
      editSchedule,
      editSchedule,
    ]);

    await expect(form.getByRole('textbox', { name: 'Prompt' })).toHaveValue(
      savedPrompt,
    );
    const minutes = form.getByRole('textbox', { name: 'Every (minutes)' });
    await expect(minutes).toHaveValue('5');
    await expect(form.getByLabelText('Ends at')).not.toHaveValue('');

    await fireEvent.change(minutes, { target: { value: '15' } });
    await saveForm(form, userEvent);

    const controls = args.content?.schedules;
    await expect(controls?.edit).toHaveBeenCalledTimes(1);
    await expect(controls?.edit).toHaveBeenCalledWith('build', {
      intervalSeconds: 900,
    });
    await expect(controls?.create).not.toHaveBeenCalled();
    await expect(controls?.manage).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  },
} satisfies Story;

export const EditsThePromptAndEnd = {
  ...SchedulesInspector,
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ args, canvas, userEvent }): Promise<void> => {
    const form = await openFromRow(canvas, userEvent, [
      editSchedule,
      editSchedule,
    ]);

    const local = '2099-06-04T13:00';
    const prompt = form.getByRole('textbox', { name: 'Prompt' });
    await fireEvent.change(prompt, { target: { value: ' ' } });
    await fireEvent.change(form.getByLabelText('Ends at'), {
      target: { value: local },
    });
    await saveForm(form, userEvent);
    await expect(await form.findByRole('alert')).toHaveTextContent(
      'Enter a Prompt',
    );

    const text = 'Check the build';
    await fireEvent.change(prompt, { target: { value: text } });
    await saveForm(form, userEvent);
    await expect(args.content?.schedules?.edit).toHaveBeenCalledWith('build', {
      prompt: [{ type: 'text', text }],
      endsAt: new Date(local).getTime(),
    });
  },
} satisfies Story;

export const DeletesAfterConfirmation = {
  ...SchedulesInspector,
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ args, canvas, userEvent }): Promise<void> => {
    const deleteSchedule = 'Delete Schedule';

    const dialog = await openFromRow(canvas, userEvent, [
      deleteSchedule,
      deleteSchedule,
    ]);

    const manage = args.content?.schedules?.manage;
    await expect(manage).not.toHaveBeenCalled();
    const confirm = dialog.getByRole('button', { name: deleteSchedule });
    await settleOverlays(confirm);
    await userEvent.click(confirm);
    await expect(manage).toHaveBeenCalledWith('build', 'delete');
  },
} satisfies Story;

export const PausesAndResumes = {
  ...SchedulesInspector,
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ args, canvas, userEvent }): Promise<void> => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Pause Schedule' }),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'Resume Schedule' }),
    );

    const manage = args.content?.schedules?.manage;
    await expect(manage).toHaveBeenCalledWith('build', 'pause');
    await expect(manage).toHaveBeenCalledWith('nightly', 'resume');
  },
} satisfies Story;

const saved = Schedules.args?.content?.schedules;

if (!saved) throw new Error('The Schedules story needs saved Schedules');

const taskSchedules = saved.items.map((item) => ({ ...item, listed: true }));

// A task Schedule belongs to Scheduled, so its Session changes only its end time.
export const EditsATaskScheduleEnd = {
  ...SchedulesInspector,
  args: {
    content: {
      ...sections.args.content,
      schedules: { ...saved, items: taskSchedules },
    },
  },
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ args, canvas, userEvent }): Promise<void> => {
    const form = await openFromRow(canvas, userEvent, [
      editSchedule,
      'Edit Schedule end',
    ]);

    await expect(
      form.queryByRole('textbox', { name: 'Prompt' }),
    ).not.toBeInTheDocument();
    const local = '2099-06-04T13:00';
    await fireEvent.change(form.getByLabelText('Ends at'), {
      target: { value: local },
    });
    await saveForm(form, userEvent);
    await expect(args.content?.schedules?.setEnd).toHaveBeenCalledWith(
      'build',
      new Date(local).getTime(),
    );
  },
} satisfies Story;

export const SchedulesOnce = {
  ...Schedules,
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ args, canvas, userEvent }): Promise<void> => {
    await userEvent.click(canvas.getByRole('button', { name: addFollowUp }));

    const form = within(await screen.findByRole('dialog', { name: formTitle }));

    const text = 'Check the nightly build once';
    const local = '2099-06-03T12:00';
    await fireEvent.change(form.getByRole('textbox', { name: 'Prompt' }), {
      target: { value: text },
    });
    await fireEvent.change(form.getByLabelText('Run at'), {
      target: { value: local },
    });
    const save = form.getByRole('button', { name: 'Schedule' });
    await settleOverlays(save);
    await userEvent.click(save);

    const create = args.content.schedules?.create;
    await expect(create).toHaveBeenCalledTimes(1);
    await expect(create).toHaveBeenCalledWith({
      prompt: [{ type: 'text', text }],
      onceAt: new Date(local).getTime(),
    });
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  },
} satisfies Story;

export const WorkbenchShowsScheduled = {
  ...Schedules,
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ canvas }): Promise<void> => {
    await expect(
      canvas.getByRole('group', { name: 'Scheduled' }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole('group', { name: 'Follow-ups' }),
    ).not.toBeInTheDocument();
  },
} satisfies Story;
