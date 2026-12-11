import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import {
  useState,
  type ComponentProps,
  type Dispatch,
  type JSX,
  type SetStateAction,
} from 'react';
import { Platform, View } from 'react-native';
import { action } from 'storybook/actions';
import { within } from 'storybook/test';
import { ContentWidthProvider } from '#lib/product/content-layout';
import { updateComposerSettings } from '../../../../../mocks/composer-mock';
import {
  ComposerAgentModelControl,
  type ComposerConfigurationProps,
} from './composer-configuration';
import {
  ContextAtOrange as orange,
  ContextInUse as inUse,
  ContextNearlyFull as nearlyFull,
  ContextWithoutBreakdown as noBreakdown,
  EffortMenu as effortMenu,
  NewSessionSheet as newSessionSheet,
  WiderEffortLabels as widerEffort,
  defaultEffortConfiguration,
  fastModeConfiguration,
  longListsConfiguration,
  newSessionConfiguration,
  openingConfiguration,
  otherOptionsConfiguration,
  parameterizedModelOptions,
} from './composer-configuration-fixtures';

const meta = {
  title: 'Composer/ComposerConfiguration',
  component: ComposerAgentModelControl,
  args: defaultEffortConfiguration,
  argTypes: {
    configuration: { control: false },
    disabled: { control: 'boolean' },
    context: { control: false },
  },
} satisfies Meta<typeof ComposerAgentModelControl>;

export default meta;

type Story = StoryObj<typeof meta>;

/*
 * No story for a configuration with no Agent, no Agent choices and no model: the control draws
 * nothing at all.
 */

// An effort the Agent's own catalog does not list falls back to its default.
export const DefaultEffort: Story = {
  name: 'Default effort',
  args: defaultEffortConfiguration,
  render: ConfigurationRender,
};

type RenderProps = ComponentProps<typeof ComposerAgentModelControl>;

function ConfigurationRender(args: RenderProps): JSX.Element {
  const configuration = useInteractiveConfiguration(args.configuration);

  return (
    <View className="p-4">
      <ComposerAgentModelControl {...args} configuration={configuration} />
    </View>
  );
}

// Portable stories also run at a desktop viewport, without Storybook's viewport toolbar.
function PhoneConfigurationRender(args: RenderProps): JSX.Element {
  return (
    <ContentWidthProvider wide={false}>
      <ConfigurationRender {...args} />
    </ContentWidthProvider>
  );
}

// Enough Agents and models that both lists scroll inside the picker.
export const LongLists: Story = {
  name: 'Long Agent and model lists',
  args: longListsConfiguration,
  render: DefaultEffort.render,
};

export const FastMode: Story = {
  name: 'Fast mode on',
  args: fastModeConfiguration,
  render: DefaultEffort.render,
};

/*
 * Fast mode and an Agent's other select options sit in Configure beside its model and effort, so
 * the closed trigger cannot show them: this story opens Configure.
 */
export const OtherOptions: Story = {
  name: 'Other options',
  args: otherOptionsConfiguration,
  render: DefaultEffort.render,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Agent and model' }),
    );
  },
};

export const ParameterizedModelOptions: Story = {
  name: 'Parameterized model options',
  args: parameterizedModelOptions,
  render: DefaultEffort.render,
  play: OtherOptions.play,
};

// Before Send the same Drill adds Agent selection; after Send its row is read-only.
export const NewSession: Story = { args: newSessionConfiguration };

// The Session opens and takes this device's last choices, so its options are still loading.
export const LoadingConfiguration: Story = { args: openingConfiguration };

function useInteractiveConfiguration(
  configuration: ComposerConfigurationProps,
): ComposerConfigurationProps {
  const [configOptions, setConfigOptions] = useState(
    configuration.configOptions,
  );

  const onConfigChange = configurationChanged(setConfigOptions);

  return { ...configuration, configOptions, onConfigChange };
}

type SetConfigOptions = Dispatch<
  SetStateAction<ComposerConfigurationProps['configOptions']>
>;

function configurationChanged(
  setConfigOptions: SetConfigOptions,
): ComposerConfigurationProps['onConfigChange'] {
  return (configId, value) => {
    action('configuration changed')(configId, value);
    setConfigOptions((options) =>
      updateComposerSettings(options, configId, value),
    );
  };
}

const phone = { viewport: { value: 'phone' } };

const darkPhone = { ...phone, mode: 'dark' };

const openSheet: NonNullable<Story['play']> = async ({ canvas, userEvent }) => {
  if (Platform.OS === 'web')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Agent and model' }),
    );
};

export const ContextInUse: Story = {
  args: inUse,
  globals: darkPhone,
  render: PhoneConfigurationRender,
  play: openSheet,
};

export const ContextNearlyFull: Story = {
  ...ContextInUse,
  args: nearlyFull,
};

export const ContextLight: Story = {
  ...ContextInUse,
  globals: { ...phone, mode: 'light' },
};

export const ContextWithoutBreakdown: Story = {
  ...ContextInUse,
  args: noBreakdown,
};

export const ContextAtOrange: Story = {
  ...ContextInUse,
  args: orange,
};

export const NewSessionSheet: Story = {
  ...ContextInUse,
  args: newSessionSheet,
};

export const AgentPage: Story = {
  ...NewSessionSheet,
  play: async (step) => {
    if (Platform.OS !== 'web') return;
    await openSheet(step);

    const agent = await within(document.body).findByRole('button', {
      name: /^Agent,/,
    });

    await step.userEvent.click(agent);
  },
};

export const WiderEffortLabels: Story = {
  ...NewSessionSheet,
  args: widerEffort,
};

export const EffortMenu: Story = {
  ...NewSessionSheet,
  args: effortMenu,
};
