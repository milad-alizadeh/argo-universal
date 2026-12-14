import { settleLayout } from '@repo/kit/mocks/story-layout';
import { expect } from 'storybook/test';
import { claudeDescribedRequest } from '../../../../../mocks/requests/elicitation/claude-elicitation';
import {
  meta as elicitationTestMeta,
  type Story,
} from '../../../../../mocks/requests/elicitation/elicitation-form-story.test.mocks';
import {
  configurationRequest,
  configurationValues,
  functionNameRequest,
  invalidSchemaRequest,
} from '../request.mocks';

const meta = {
  ...elicitationTestMeta,
  title: 'Tests/Requests/ElicitationForm/Fields',
};

export default meta;

const validPort = { ...configurationValues, port: '8080' };

// Only a question card says what to choose; a form's fields need no hint.
const choiceHint = /^Choose one/;

function formFields(width: number): Story {
  return {
    args: {
      request: configurationRequest,
      initialValues: configurationValues,
    },
    play: async ({ canvas, userEvent, args }) => {
      await settleLayout(width);
      await userEvent.click(canvas.getByRole('button', { name: 'Next' }));
      await expect(canvas.getByText(/1024.*65535/)).toBeVisible();
      await expect(canvas.getByText('Fix Port to submit')).toBeVisible();
      await expect(canvas.queryByText(choiceHint)).not.toBeInTheDocument();
      await expect(canvas.getByRole('button', { name: 'Next' })).toBeDisabled();
      const port = canvas.getByRole('textbox', { name: 'Port' });
      await userEvent.clear(port);
      await userEvent.type(port, '3.5');
      await expect(canvas.getByText(/whole number/)).toBeVisible();
      await userEvent.clear(port);
      await userEvent.type(port, '8080');
      await userEvent.click(canvas.getByRole('button', { name: 'Next' }));
      // Expo's web switch hides its input under the drawn track, so a press lands on its title.
      await userEvent.click(canvas.getByText('Enable logging'));
      await userEvent.click(canvas.getByRole('button', { name: 'Submit' }));
      await expect(args.onAnswer).toHaveBeenCalledWith({
        action: 'accept',
        content: { name: 'argo-server', port: 8080, enableLogging: false },
      });
    },
  };
}

export const FormFieldsPhone = formFields(390);

export const FormFieldsWide = formFields(1440);

// The message asks for the one string, and its row is titled by the field's name.
function textField(width: number): Story {
  return {
    args: { request: functionNameRequest },
    play: async ({ canvas, userEvent, args }) => {
      await settleLayout(width);
      await expect(
        canvas.getByRole('heading', { name: functionNameRequest.message }),
      ).toBeVisible();
      const name = canvas.getByRole('textbox', { name: /^Function name/ });
      await expect(name).toHaveValue('processData');
      await expect(canvas.queryByText(choiceHint)).not.toBeInTheDocument();
      await userEvent.clear(name);
      await userEvent.type(name, 'parseConfig');
      await userEvent.click(canvas.getByRole('button', { name: 'Submit' }));
      await expect(args.onAnswer).toHaveBeenCalledWith({
        action: 'accept',
        content: { name: 'parseConfig' },
      });
    },
  };
}

export const TextFieldPhone = textField(390);

export const TextFieldWide = textField(1440);

export const SubmitWithEnter: Story = {
  args: { request: configurationRequest, initialValues: validPort },
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout('wide');
    await userEvent.click(canvas.getByRole('textbox', { name: /^Name/ }));
    await userEvent.keyboard('{Enter}');
    await expect(args.onAnswer).not.toHaveBeenCalled();
    await expect(canvas.getByRole('textbox', { name: 'Port' })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Enter}');
    await expect(args.onAnswer).toHaveBeenCalledTimes(1);
  },
};

// Skip moves past a field without submitting the request.
function skip(width: number): Story {
  return {
    args: { request: configurationRequest },
    play: async ({ canvas, userEvent, args }) => {
      await settleLayout(width);
      await userEvent.click(canvas.getByRole('button', { name: 'Skip' }));
      await expect(args.onAnswer).not.toHaveBeenCalled();
      await expect(canvas.getByRole('textbox', { name: 'Port' })).toBeVisible();
    },
  };
}

export const SkipFieldPhone = skip(390);

export const SkipFieldWide = skip(1440);

export const DismissWide: Story = {
  args: { request: configurationRequest },
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout('wide');
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss' }));
    await expect(args.onAnswer).toHaveBeenCalledWith({ action: 'cancel' });
  },
};

export const InvalidSchema: Story = {
  args: { request: invalidSchemaRequest },
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout('wide');
    await expect(canvas.getByRole('button', { name: 'Submit' })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss' }));
    await expect(args.onAnswer).toHaveBeenCalledWith({ action: 'cancel' });
  },
};

function clearOptionalNumber(width: number): Story {
  return {
    args: { request: configurationRequest, initialValues: validPort },
    play: async ({ canvas, userEvent, args }) => {
      await settleLayout(width);
      await userEvent.click(canvas.getByRole('button', { name: 'Next' }));
      await userEvent.clear(canvas.getByRole('textbox', { name: 'Port' }));
      await userEvent.click(canvas.getByRole('button', { name: 'Next' }));
      await userEvent.click(canvas.getByRole('button', { name: 'Submit' }));
      await expect(args.onAnswer).toHaveBeenCalledWith({
        action: 'accept',
        content: { name: 'argo-server', enableLogging: true },
      });
    },
  };
}

const describedChoice =
  claudeDescribedRequest.requestedSchema.properties.question_0;

const describedOptions =
  (describedChoice && 'oneOf' in describedChoice && describedChoice.oneOf) ||
  [];

if (!describedChoice?.description || describedOptions.length < 2)
  throw new Error('Recorded catalog needs a described choice with two options');

const top = (element: Element): number => element.getBoundingClientRect().top;

// The person reads what is asked before the answers: title, question, options, then Other.
export const ChoiceQuestionAboveOptions: Story = {
  args: { request: claudeDescribedRequest },
  play: async ({ canvas }) => {
    await settleLayout(390);
    const title = canvas.getByText(describedChoice.title ?? '');
    const question = canvas.getByText(describedChoice.description ?? '');
    const first = canvas.getByText(describedOptions[0]?.title ?? '');
    const last = canvas.getByText(describedOptions.at(-1)?.title ?? '');
    const other = canvas.getByRole('textbox', { name: 'Other' });
    await expect(top(title)).toBeLessThan(top(question));
    await expect(top(question)).toBeLessThan(top(first));
    await expect(top(last)).toBeLessThan(top(other));
  },
};

export const ClearOptionalNumberPhone = clearOptionalNumber(390);

export const ClearOptionalNumberWide = clearOptionalNumber(1440);
