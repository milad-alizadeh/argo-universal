import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { expect, waitFor } from 'storybook/test';
import { VoiceGlow } from './voice-glow';
import { speaking } from './voice-glow-fixtures';

const meta = {
  title: 'Tests/Design System/Primitives/Status/VoiceGlow',
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const DistortionByHostArea: Story = {
  render: (): React.JSX.Element => (
    <>
      <View testID="small-host" style={{ width: 300, height: 200 }}>
        <VoiceGlow {...speaking} bottomCover={104} />
      </View>
      <View testID="large-host" style={{ width: 301, height: 200 }}>
        <VoiceGlow {...speaking} bottomCover={104} />
      </View>
    </>
  ),
  play: async ({ canvas }) => {
    const warp = '[data-voice-beam-warp="inner"]';
    const small = canvas.getByTestId('small-host');
    const large = canvas.getByTestId('large-host');

    await waitFor(() => expect(small.querySelector(warp)).toBeInTheDocument());
    await waitFor(() =>
      expect(large.querySelector(warp)).not.toBeInTheDocument(),
    );
  },
};
