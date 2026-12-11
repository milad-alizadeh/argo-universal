import { Button } from '@repo/kit/primitives/actions/button';
import { showToast } from '@repo/kit/primitives/overlays/toast';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { View } from 'react-native';
import { action } from 'storybook/actions';
import { resumeSchedulesToast } from './resume-schedules-toast';

const meta = {
  title: 'Sessions/ResumeSchedulesToast',
  // The toast is raised by showToast and has no component props to document.
  tags: ['!autodocs'],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const resume = action('resume');

export const ResumeOffer: Story = {
  render: () => (
    <View className="flex-row gap-2">
      <Button
        label="Undo one Archive"
        variant="secondary"
        onPress={() => showToast(resumeSchedulesToast(1, resume))}
      />
      <Button
        label="Undo several Archives"
        variant="secondary"
        onPress={() => showToast(resumeSchedulesToast(3, resume))}
      />
    </View>
  ),
};
