import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useLayoutEffect, type ReactElement } from 'react';
import { expect, screen, waitFor } from 'storybook/test';
import { settleLayout } from '#mocks/story-layout';
import { Button } from '#primitives/actions/button';
import { Text } from '#primitives/content/text';
import { Sheet } from './sheet';
import { useSheet } from './sheet-screens';

const ignore = (): void => {};

const detailsScreen = { name: 'Details' };

// Content that draws its own header, such as the Inspector's, pushing a page of its own.
function PushesDetails(): ReactElement {
  const sheet = useSheet();

  return (
    <Button
      label="Show details"
      onPress={() =>
        sheet.push({
          name: 'details',
          title: detailsScreen.name,
          children: <Text>Details page</Text>,
        })
      }
    />
  );
}

function UntitledRootSheet(): ReactElement {
  return (
    <Sheet open onOpenChange={ignore} label="Inspector" bottomEdge>
      <Sheet.Screen name="root">
        <PushesDetails />
      </Sheet.Screen>
    </Sheet>
  );
}

const openedScreen = { name: 'Opened' };

// Content that opens the sheet on a page of its own, as a Feed row opens an Agent's Feed over the Agents list.
function OpensOnAPage(): ReactElement {
  const sheet = useSheet();

  useLayoutEffect(() => {
    sheet.push({
      name: 'opened',
      title: openedScreen.name,
      children: <PushesDetails />,
    });
  }, [sheet]);

  return <Text>List page</Text>;
}

function SheetOpenedOnAPage(): ReactElement {
  return (
    <Sheet open onOpenChange={ignore} label="Inspector" bottomEdge>
      <Sheet.Screen name="root" title="List">
        <OpensOnAPage />
      </Sheet.Screen>
    </Sheet>
  );
}

const meta = {
  title: 'Tests/Design System/Primitives/Overlays/Sheet/RootScreen',
  component: UntitledRootSheet,
} satisfies Meta<typeof UntitledRootSheet>;

export default meta;

type Story = StoryObj<typeof meta>;

// An untitled root page draws no header; a page pushed over it does, with Back to the root.
export const UntitledRootPushesAScreen: Story = {
  play: async ({ userEvent }) => {
    await settleLayout('phone');
    await screen.findByRole('dialog', { name: 'Inspector' });
    await expect(screen.queryByRole('heading')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show details' }));
    await expect(
      await screen.findByRole('heading', detailsScreen),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() =>
      expect(screen.queryByRole('heading', detailsScreen)).toBeNull(),
    );
    await expect(
      screen.getByRole('button', { name: 'Show details' }),
    ).toBeVisible();
  },
};

// The page a sheet opens on closes it, even when it was pushed; only a page pushed over it goes back to it.
export const OpensOnAPushedScreen: Story = {
  render: () => <SheetOpenedOnAPage />,
  play: async ({ userEvent }) => {
    await settleLayout('phone');
    await screen.findByRole('dialog', { name: 'Inspector' });
    await expect(
      await screen.findByRole('heading', openedScreen),
    ).toBeVisible();
    await expect(screen.getByRole('button', { name: 'Close' })).toBeVisible();
    await expect(screen.queryByRole('button', { name: /^Back/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show details' }));
    await expect(
      await screen.findByRole('heading', detailsScreen),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole('button', { name: 'Back to Opened' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('heading', detailsScreen)).toBeNull(),
    );
    await expect(screen.getByRole('heading', openedScreen)).toBeVisible();
  },
};
