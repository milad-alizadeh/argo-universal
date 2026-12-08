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

// A phone's pushed page holds its search behind the header's search button, as a native header's bar does.
async function searchField(
  width: number,
  overlay: ReturnType<typeof within>,
  userEvent: Parameters<NonNullable<Story['play']>>[0]['userEvent'],
): Promise<HTMLElement> {
  if (width !== layoutWidths.phone)
    return overlay.findByRole('searchbox', { name: searchName });

  await userEvent.click(
    await overlay.findByRole('button', { name: searchName }),
  );

  return overlay.findByRole('textbox', { name: searchName });
}

function switchProject(width: number): Story {
  return {
    decorators: onPageInStack,
    play: async ({ canvas, userEvent, args }) => {
      await settleLayout(width);
      const overlay = within(document.body);
      await userEvent.click(
        canvas.getByRole('button', {
          name: `Project: ${exampleProject.name}`,
        }),
      );
      await userEvent.type(
        await searchField(width, overlay, userEvent),
        landingSearch,
      );
      await expect(
        overlay.queryByRole('radio', { name: exampleProject.name }),
      ).not.toBeInTheDocument();
      await userEvent.click(
        overlay.getByRole('radio', { name: landingProject.name }),
      );
      await expect(args.onProjectChange).toHaveBeenCalledOnce();
      await expect(args.onProjectChange).toHaveBeenCalledWith(
        landingProject.id,
      );
      await expect(
        await canvas.findByRole('button', {
          name: `Project: ${landingProject.name}`,
        }),
      ).toBeVisible();
      // One tap picks a Project and closes the picker.
      await waitFor(() =>
        expect(
          overlay.queryByRole('searchbox', { name: searchName }),
        ).not.toBeInTheDocument(),
      );
    },
  };
}

export const SwitchProjectPhone = switchProject(layoutWidths.phone);

export const SwitchProjectWide = switchProject(layoutWidths.wide);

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

const otherComputer = 'other-computer';

// The App looks at a Server on another computer, which this Device paired with.
function Paired(props: StartSessionInProps): React.JSX.Element {
  return (
    <ServerScopeProvider
      server={{ id: otherComputer, name: serverInfo.name, serverDevice: false }}
    >
      <ChoosingProject {...props} />
    </ServerScopeProvider>
  );
}

// A Server's dot leads its name, as every Server's does: its box ends before the name's begins.
function leads(dot: Element, name: Element): boolean {
  return dot.getBoundingClientRect().right <= name.getBoundingClientRect().left;
}

// A device paired to a Server on another computer names that computer, its dot before the name.
export const PairedToAnotherComputer: Story = {
  render: (args): React.JSX.Element => <Paired {...args} />,
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.phone);

    const name = canvas.getByText(serverInfo.name);
    const dot = canvas.getByRole('img', { name: 'Connected' });

    await expect(name).toBeVisible();
    await expect(dot).toBeVisible();
    await expect(leads(dot, name)).toBe(true);
  },
};

// Labels in one column: each starts at the same left edge, to the pixel.
function shareLeftEdge(elements: Element[]): boolean {
  const lefts = elements.map((element) =>
    Math.round(element.getBoundingClientRect().left),
  );

  return new Set(lefts).size === 1;
}

const checkoutLabel = 'New worktree from main';

// One Server: its line's name lines up with the Project's and checkout's labels, its dot in the gutter before them.
export const PairedChoicesAlignPhone: Story = {
  render: (args): React.JSX.Element => <Paired {...args} />,
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.phone);

    const project = canvas.getByRole('button', {
      name: `Project: ${exampleProject.name}`,
    });

    await expect(
      shareLeftEdge([
        canvas.getByText(serverInfo.name),
        within(project).getByText(exampleProject.name),
        canvas.getByText(checkoutLabel),
      ]),
    ).toBe(true);
  },
};

// A phone holding two Servers draws one dot, before the Server choice's name, and the three labels still share a column.
export const PairedSeveralServersPhone: Story = {
  args: {
    servers: [
      { value: otherComputer, label: serverInfo.name },
      { value: 'mini-key', label: 'Mac mini' },
    ],
    serverId: otherComputer,
  },
  render: (args): React.JSX.Element => <Paired {...args} />,
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.phone);

    const server = canvas.getByRole('button', {
      name: `Server: ${serverInfo.name}`,
    });

    const project = canvas.getByRole('button', {
      name: `Project: ${exampleProject.name}`,
    });

    const serverName = within(server).getByText(serverInfo.name);

    const dots = canvas.getAllByRole('img', { name: 'Connected' });
    const [dot] = dots;

    await expect(dots).toHaveLength(1);
    // On the Server's own row, not a line above it.
    await expect(
      dot &&
        Math.abs(
          centreY(dot.getBoundingClientRect()) -
            centreY(server.getBoundingClientRect()),
        ) <= 1,
    ).toBe(true);
    await expect(dot && leads(dot, server)).toBe(true);
    await expect(
      shareLeftEdge([
        serverName,
        within(project).getByText(exampleProject.name),
        canvas.getByText(checkoutLabel),
      ]),
    ).toBe(true);
  },
};

const centreY = (box: DOMRect): number => (box.top + box.bottom) / 2;
