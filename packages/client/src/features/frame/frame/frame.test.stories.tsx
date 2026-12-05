import { settleLayout } from '@repo/kit/mocks/story-layout';
import { Button } from '@repo/kit/primitives/actions/button';
import {
  Inspector,
  InspectorPlaceOffer,
} from '@repo/kit/primitives/scaffolds/inspector';
import { ScreenStackHeader } from '@repo/kit/primitives/scaffolds/screen';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { expect, waitFor } from 'storybook/test';
import {
  SessionBandClaim,
  useSessionPanels,
  WorkbenchChangesSummary,
} from '#features/sessions';
import { FrameSessionMemoryProvider } from '#lib/product/frame-session-memory';
import { WindowBandProvider } from '#lib/product/window-band';
import { LayoutListMock } from '../components/layout-list.mocks';
import { Scaffold } from '../scaffold/scaffold';
import { useFrameState } from './frame';
import { holdInspectorWidthStorage } from './kept-inspector-width.test.mocks';

const showInspectorLabel = 'Show Inspector';

const hideInspectorLabel = 'Hide Inspector';

const expanded = 'aria-pressed';

const switchSession = 'Switch Session';

const openChanges = 'Open Changes overview';

const expandInspector = 'Expand Inspector';

// The Frame's own sidebar and Inspector state around a page, as the App's Frame holds them.
function FrameStatePage({
  content,
}: {
  content: ReactNode;
}): React.JSX.Element {
  const { scaffold, inspectorPlace, bandPlaces } = useFrameState();

  return (
    <View className="flex-1">
      <InspectorPlaceOffer value={inspectorPlace}>
        <WindowBandProvider places={bandPlaces}>
          <Scaffold
            {...scaffold}
            sizeClass="wide"
            sidebar={null}
            list={<LayoutListMock name="Sessions" />}
            page={content}
          />
        </WindowBandProvider>
      </InspectorPlaceOffer>
    </View>
  );
}

const changesOnly = ['changes'];

// A Session's Workbench card opens its Changes tab in the Inspector.
function SessionPage({ title }: { title: string }): React.JSX.Element {
  const panels = useSessionPanels(changesOnly, title);
  const open = panels.state.tabs.length > 0;
  const toggleChanges = (): void => panels.toggle('changes');

  return (
    <>
      <ScreenStackHeader title={title} />
      <SessionBandClaim
        title={title}
        sessionId={title}
        status="idle"
        startedAt={null}
        workbench={{
          sections: [
            {
              key: 'changes',
              title: 'Changes',
              summary: <WorkbenchChangesSummary onOpenChange={toggleChanges} />,
              onOpen: toggleChanges,
            },
          ],
          onOpenInspector: toggleChanges,
        }}
      />
      <Inspector title="Changes" open={open} onOpenChange={() => panels.hide()}>
        {null}
      </Inspector>
    </>
  );
}

const meta = {
  title: 'Tests/Frame',
  component: FrameStatePage,
  decorators: [
    (Story): React.JSX.Element => (
      <FrameSessionMemoryProvider>
        <Story />
      </FrameSessionMemoryProvider>
    ),
  ],
  parameters: { screenPreview: true },
  args: { content: null },
  // The narrowest window whose page gutter holds the Workbench with the list shown.
  beforeEach: async (): Promise<void> => {
    await settleLayout(1856);
  },
} satisfies Meta<typeof FrameStatePage>;

export default meta;

type Story = StoryObj<typeof meta>;

// The Workbench opens Changes and the band's fixed Inspector toggle closes it.
export const ChangesOpensInspector: Story = {
  args: {
    content: <SessionPage title="Fix login" />,
  },
  play: async ({ canvas, userEvent }) => {
    const changes = await canvas.findByRole('button', {
      name: openChanges,
    });

    await expect(
      canvas.getByRole('button', { name: showInspectorLabel }),
    ).toHaveAttribute(expanded, 'false');
    await userEvent.click(changes);
    await expect(
      canvas.getByRole('button', { name: hideInspectorLabel }),
    ).toHaveAttribute(expanded, 'true');
    await expect(
      await canvas.findByRole('heading', { name: 'Changes' }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: hideInspectorLabel }),
    );
    await expect(
      canvas.getByRole('button', { name: showInspectorLabel }),
    ).toHaveAttribute(expanded, 'false');
  },
};

const longTitle =
  'Build the Session layout from spec 0003, wire the Inspector to the changed files and keep the Composer pinned to the bottom of the window';

// The heading keeps a long title accessible and on one line as the Inspector opens.
export const LongSessionTitle: Story = {
  args: {
    content: <SessionPage title={longTitle} />,
  },
  play: async ({ canvas, userEvent }) => {
    const heading = await canvas.findByRole('heading', { name: longTitle });
    const detail = canvas.getByTestId('desktop-detail');
    const lineHeight = Number.parseFloat(getComputedStyle(heading).lineHeight);

    for (const open of [false, true]) {
      if (open) {
        await userEvent.click(
          canvas.getByRole('button', { name: showInspectorLabel }),
        );
        await expect(
          canvas.getByRole('button', { name: hideInspectorLabel }),
        ).toHaveAttribute(expanded, 'true');
      }

      await expect(heading.getBoundingClientRect().height).toBeLessThan(
        lineHeight * 1.5,
      );
      await expect(heading.getBoundingClientRect().right).toBeLessThanOrEqual(
        detail.getBoundingClientRect().right,
      );
    }
  },
};

function SwitchSessions({
  prefix = 'Workbench',
}: {
  prefix?: string;
}): React.JSX.Element {
  const [session, setSession] = useState('First');

  return (
    <>
      <Button
        label={switchSession}
        onPress={() => setSession(session === 'First' ? 'Second' : 'First')}
      />
      <FrameStatePage
        content={<SessionPage key={session} title={`${prefix} ${session}`} />}
      />
    </>
  );
}

export const WorkbenchPerSession: Story = {
  render: () => <SwitchSessions />,
  play: async ({ canvas, userEvent }) => {
    const toggle = await canvas.findByRole('button', {
      name: 'Toggle Workbench',
    });

    await expect(toggle).toHaveAttribute(expanded, 'true');
    await userEvent.click(toggle);
    await userEvent.click(canvas.getByRole('button', { name: switchSession }));
    await expect(toggle).toHaveAttribute(expanded, 'true');
    await userEvent.click(canvas.getByRole('button', { name: switchSession }));
    await expect(toggle).toHaveAttribute(expanded, 'false');
  },
};

export const InspectorExpansionPerSession: Story = {
  render: () => <SwitchSessions prefix="Inspector" />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: openChanges }),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: expandInspector }),
    );
    await userEvent.click(canvas.getByRole('button', { name: switchSession }));
    await userEvent.click(
      await canvas.findByRole('button', { name: openChanges }),
    );
    await expect(
      canvas.getByRole('button', { name: expandInspector }),
    ).toHaveAttribute(expanded, 'false');
    await userEvent.click(canvas.getByRole('button', { name: switchSession }));
    await expect(
      canvas.getByRole('button', { name: 'Restore Inspector' }),
    ).toHaveAttribute(expanded, 'true');
  },
};

const dividerWidth = 'aria-valuenow';

let storedWidth: ReturnType<typeof holdInspectorWidthStorage>;

export const InspectorWidthBeatsALateRestore: Story = {
  args: {
    content: <SessionPage title="Release checklist" />,
  },
  beforeEach: () => {
    storedWidth = holdInspectorWidthStorage();

    return storedWidth.close;
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: openChanges }),
    );

    const divider = canvas.getByRole('separator', { name: 'Resize Inspector' });
    const initial = Number(divider.getAttribute(dividerWidth));
    divider.focus();
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(storedWidth.writes).toHaveLength(1));
    const first = Number(divider.getAttribute(dividerWidth));
    await expect(first).toBeGreaterThan(initial);
    await userEvent.keyboard('{ArrowLeft}');
    const latest = Number(divider.getAttribute(dividerWidth));
    await expect(latest).toBeGreaterThan(first);
    await expect(storedWidth.writes).toHaveLength(1);
    await expect(storedWidth.reads).toBe(1);

    storedWidth.read.resolve('{"width":432}');
    await storedWidth.read.promise;
    storedWidth.firstWrite.resolve();

    await waitFor(() => expect(storedWidth.writes).toHaveLength(2));
    await expect(divider).toHaveAttribute(dividerWidth, String(latest));
    await expect(
      storedWidth.writes.map((value) => JSON.parse(value).width),
    ).toEqual([first, latest]);
  },
};
