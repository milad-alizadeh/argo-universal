import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import { Screen } from '@repo/kit/primitives/scaffolds/screen';
import { withStack } from '@repo/kit/story-stack';
import { newSessionProjects, serverInfo } from '@repo/mocks/app';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { useState } from 'react';
import { View } from 'react-native';
import { expect, fn, waitFor, within } from 'storybook/test';
import { ownServerId, ServerScopeProvider } from '#lib/product/server-scope';
import { StartSessionIn, type StartSessionInProps } from './start-session-in';
import { severalServers } from './start-session-in-fixtures';

const searchName = 'Search Project';

const [exampleProject, landingProject] = ((): [
  (typeof newSessionProjects)[number],
  (typeof newSessionProjects)[number],
] => {
  const [first, second] = newSessionProjects;

  if (!first || !second)
    throw new Error('Recorded catalog needs two Projects.');

  return [first, second];
})();

const otherServer = ((): (typeof severalServers.servers)[number] => {
  const [, second] = severalServers.servers;

  if (!second) throw new Error('Recorded catalog needs two Servers.');

  return second;
})();

// A search that only the second Project's name or folder matches.
const landingSearch = landingProject.name.slice(0, 4).toLowerCase();

if (
  [exampleProject.name, exampleProject.path].some((text) =>
    text.toLowerCase().includes(landingSearch),
  )
)
  throw new Error(
    'Recorded catalog needs a Project whose name the other Project lacks.',
  );

// Swaps the chosen Project in, as New Session does when the reader picks one.
function ChoosingProject(props: StartSessionInProps): React.JSX.Element {
  const [projectId, setProjectId] = useState(props.projectId);

  return (
    <View className="p-4">
      <StartSessionIn
        {...props}
        projectId={projectId}
        onProjectChange={(id) => {
          props.onProjectChange(id);
          setProjectId(id);
        }}
      />
    </View>
  );
}

const meta = {
  title: 'Tests/Composer/StartSessionIn',
  component: StartSessionIn,
  render: (args): React.JSX.Element => <ChoosingProject {...args} />,
  args: {
    serverName: serverInfo.name,
    serverConnected: true,
    servers: [],
    serverId: ownServerId,
    onServerChange: fn(),
    projects: newSessionProjects,
    projectId: exampleProject.id,
    onProjectChange: fn(),
    checkout: {
      branch: 'main',
      newWorktree: true,
      onNewWorktreeChange: fn(),
    },
  },
} satisfies Meta<typeof StartSessionIn>;

export default meta;

type Story = StoryObj<typeof meta>;

// The screen the picker sits on: a phone's stack draws its header and pushes the picker's page over it.
const onPageInStack: NonNullable<Story['decorators']> = [
  (Story): React.JSX.Element => (
    <Screen title="New session">
      <Story />
    </Screen>
  ),
  withStack(),
];

// The wide window's picker holds its search field at the top of its popover.
const searchField = (
  overlay: ReturnType<typeof within>,
): Promise<HTMLElement> =>
  overlay.findByRole('searchbox', { name: searchName });

// Wide: the pill opens the searchable picker, where typing narrows the Projects before one is picked.
export const SwitchProjectWide: Story = {
  decorators: onPageInStack,
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout(layoutWidths.wide);
    const overlay = within(document.body);
    await userEvent.click(
      canvas.getByRole('button', { name: `Project: ${exampleProject.name}` }),
    );
    await userEvent.type(await searchField(overlay), landingSearch);
    await expect(
      overlay.queryByRole('radio', { name: exampleProject.name }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      overlay.getByRole('radio', { name: landingProject.name }),
    );
    await expectProjectChosen(args, canvas);
    // One tap picks a Project and closes the picker.
    await waitFor(() =>
      expect(
        overlay.queryByRole('searchbox', { name: searchName }),
      ).not.toBeInTheDocument(),
    );
  },
};

/*
 * Phone: the pill opens a dropdown menu in place, with no search and no page of its own (#3124). The menu names
 * itself "Project" and the pill shows the Project chosen, as every Menu pill does.
 */
export const SwitchProjectPhone: Story = {
  decorators: onPageInStack,
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout(layoutWidths.phone);
    const overlay = within(document.body);
    await expect(canvas.getByText(exampleProject.name)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Project' }));

    const chosen = await overlay.findByRole('menuitemradio', {
      name: landingProject.name,
    });

    await expect(
      overlay.queryByRole('searchbox', { name: searchName }),
    ).not.toBeInTheDocument();
    await settleOverlays(chosen);
    await userEvent.click(chosen);
    await expect(args.onProjectChange).toHaveBeenCalledOnce();
    await expect(args.onProjectChange).toHaveBeenCalledWith(landingProject.id);
    await expect(await canvas.findByText(landingProject.name)).toBeVisible();
    // Choosing closes the menu.
    await waitFor(() =>
      expect(
        overlay.queryByRole('menuitemradio', { name: landingProject.name }),
      ).not.toBeInTheDocument(),
    );
  },
};

// The chosen Project is reported once and names the wide window's pill.
async function expectProjectChosen(
  args: { onProjectChange: StartSessionInProps['onProjectChange'] },
  canvas: ReturnType<typeof within>,
): Promise<void> {
  await expect(args.onProjectChange).toHaveBeenCalledOnce();
  await expect(args.onProjectChange).toHaveBeenCalledWith(landingProject.id);
  await expect(
    await canvas.findByRole('button', {
      name: `Project: ${landingProject.name}`,
    }),
  ).toBeVisible();
}

// Phone: the Server pill opens its own dropdown menu too, and choosing reports the Server (#3124).
export const SwitchServerPhone: Story = {
  args: { servers: severalServers.servers, serverId: ownServerId },
  decorators: onPageInStack,
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout(layoutWidths.phone);
    const overlay = within(document.body);

    await userEvent.click(canvas.getByRole('button', { name: 'Server' }));

    const chosen = await overlay.findByRole('menuitemradio', {
      name: otherServer.label,
    });

    await settleOverlays(chosen);
    await userEvent.click(chosen);
    await expect(args.onServerChange).toHaveBeenCalledWith(otherServer.value);
  },
};

// Phone: the Checkout pill opens its two choices in place, and choosing reports the checkout (#3124).
export const SwitchCheckoutPhone: Story = {
  decorators: onPageInStack,
  play: async ({ canvas, userEvent, args }) => {
    await settleLayout(layoutWidths.phone);
    const overlay = within(document.body);

    await expect(canvas.getByText('New worktree from main')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Checkout' }));

    const chosen = await overlay.findByRole('menuitemradio', {
      name: 'Local',
    });

    await settleOverlays(chosen);
    await userEvent.click(chosen);
    await expect(args.checkout.onNewWorktreeChange).toHaveBeenCalledWith(false);
  },
};

// On the Server's own computer the App does not name the host.
export const ServerOnThisComputer: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(serverInfo.name)).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole('img', { name: 'Connected' }),
    ).not.toBeInTheDocument();
  },
};

// A lost Connection still shows, even without the host's name.
export const ReconnectingOnThisComputer: Story = {
  args: { serverConnected: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Reconnecting…')).toBeVisible();
    await expect(canvas.queryByText(serverInfo.name)).not.toBeInTheDocument();
  },
};

// A device paired to a Server on another computer names that computer.
export const PairedToAnotherComputer: Story = {
  render: (args): React.JSX.Element => (
    <ServerScopeProvider
      server={{
        id: 'other-computer',
        name: serverInfo.name,
        serverDevice: false,
      }}
    >
      <ChoosingProject {...args} />
    </ServerScopeProvider>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText(serverInfo.name)).toBeVisible();
    await expect(canvas.getByRole('img', { name: 'Connected' })).toBeVisible();
  },
};
