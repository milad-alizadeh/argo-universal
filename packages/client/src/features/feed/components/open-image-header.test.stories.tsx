import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { Pressable, View } from 'react-native';
import { expect, fn, waitFor } from 'storybook/test';
import { OpenImageHeader, useImageChrome } from './open-image-header';

const imageName = 'composer-tray.png';

interface ViewerProps {
  title: string;
  onDone: () => void;
}

// The phone viewer's bar over a stand-in for its image, which a tap on toggles the bar as the viewer's image does.
function Viewer({ title, onDone }: ViewerProps): React.JSX.Element {
  const chrome = useImageChrome();

  return (
    <View className="h-96 w-full">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Image"
        className="flex-1"
        onPress={chrome.toggle}
      />
      <OpenImageHeader title={title} shown={chrome.shown} onDone={onDone} />
    </View>
  );
}

const meta = {
  title: 'Tests/Feed/OpenImageHeader',
  component: Viewer,
  args: { title: imageName, onDone: fn() },
} satisfies Meta<typeof Viewer>;

export default meta;

type Story = StoryObj<typeof meta>;

// The bar opens shown with the image's name; a tap on the image hides it and the next brings it back.
export const TapTogglesTheBar: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText(imageName)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Image' }));
    await waitFor(() =>
      expect(canvas.queryByText(imageName)).not.toBeInTheDocument(),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Image' }));
    await waitFor(() =>
      expect(canvas.getByText(imageName)).toBeInTheDocument(),
    );
  },
};

// Done closes the viewer; a tap on the image no longer does.
export const DoneCloses: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Image' }));
    await expect(args.onDone).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Image' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Done' }));
    await expect(args.onDone).toHaveBeenCalledOnce();
  },
};
