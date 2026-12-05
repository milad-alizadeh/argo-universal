import {
  type DrawAnswer,
  type DrawRequest,
  treeAnswer,
} from '@repo/contracts/plugins/page-draw';
import type { WireNode } from '@repo/contracts/plugins/wire';
import {
  drawsNothing,
  emptyPage,
} from '@repo/contracts/plugins/wire-empty-page';
import { renderCounter } from '@repo/kit/mocks/render-counts';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import { Sheet } from '@repo/kit/primitives/overlays/sheet';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { Profiler, type ReactElement, useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { type PageOpening, usePluginPageRoot } from '#features/plugins';
import { useSessionPanels } from '#features/sessions';
import {
  MockPageDraws,
  useMockPageAddresses,
} from '../../../features/plugins/hooks/page-addresses-mock.mocks';
import type { PluginCardLine } from './sections/plugin-card-rows';
import { pluginCardKey } from './sections/plugin-card-section';
import {
  WorkbenchOverview,
  type WorkbenchRow,
} from './session-workbench-sheet-rows';
import { useWorkbenchCardPages } from './use-workbench-card-pages';

const cardKey = pluginCardKey('notes', 'notes');

const notes = { pluginId: 'notes', path: '/notes', projectId: 'project' };

const text: WireNode = {
  type: 'Text',
  key: '0',
  props: { children: 'A note' },
  children: [],
  slots: {},
};

// Each story's Session is its own, so the panels one leaves in memory never reach another.
let sessions = 0;

const nextSessionId = (): string => {
  sessions += 1;

  return `session-${sessions}`;
};

const other = { ...notes, path: '/other' };

const blank = { ...notes, path: '/blank' };

const blankKey = pluginCardKey('notes', 'blank');

const otherText = 'Unrelated note';

const updatedText = 'Updated note';

const updateFirstCard = 'Update first card';

const phoneSheetLabel = 'Card row projections';

const renders = renderCounter();

const noCard = 'No card';

const blankAnswered = 'Blank Page answered empty';

const cardDrawn = 'Card drawn';

const tabOpen = 'Tab open';

const tabClosed = 'Tab closed';

const fill = 'Fill';

type Answer = 'waiting' | 'filled' | 'empty' | 'updated';

class CardServer {
  private answer: Answer;
  private waiting: (() => void)[] = [];

  constructor(answer: Answer) {
    this.answer = answer;
  }

  readonly draw = ({ path, known }: DrawRequest): Promise<DrawAnswer> => {
    if (path === other.path)
      return Promise.resolve(drawnText(otherText, known));

    if (path === blank.path) return Promise.resolve(drawn(emptyPage(), known));

    return this.answer === 'waiting'
      ? new Promise((resolve) =>
          this.waiting.push(() => resolve(this.drawn(known))),
        )
      : Promise.resolve(this.drawn(known));
  };

  reply(answer: Answer): void {
    this.answer = answer;

    if (answer === 'waiting') return;

    for (const resolve of this.waiting.splice(0)) resolve();
  }

  private drawn(known: string | undefined): DrawAnswer {
    if (this.answer === 'updated') return drawnText(updatedText, known);

    return drawn(this.answer === 'filled' ? text : emptyPage(), known);
  }
}

const drawn = (root: WireNode, known: string | undefined): DrawAnswer => ({
  ...treeAnswer(root, undefined, known),
  pages: 0,
});

const drawnText = (children: string, known: string | undefined): DrawAnswer =>
  drawn({ ...text, props: { children } }, known);

type CardsProps = {
  sessionId: string;
  answer: Answer;
  twoCards?: boolean;
  declared?: boolean;
  closeTab?: (key: string) => void;
};

// A new mount reads through a fresh cache, as a Session page does once its previous cache expires.
function MountedCards(props: CardsProps): ReactElement {
  const [server] = useState(() => new CardServer(props.answer));

  return (
    <MockPageDraws draw={server.draw}>
      {props.twoCards ? (
        <TwoCards sessionId={props.sessionId} server={server} />
      ) : (
        <ReadCards {...props} server={server} />
      )}
    </MockPageDraws>
  );
}

function ReadCards({
  sessionId,
  answer,
  declared,
  closeTab,
  server,
}: CardsProps & { server: CardServer }): ReactElement {
  const addresses = useMockPageAddresses();

  const { filled } = useWorkbenchCardPages(
    [
      ...(declared ? [{ key: cardKey, opening: { ...notes, sessionId } }] : []),
      { key: blankKey, opening: { ...blank, sessionId } },
    ],
    closeTab,
  );

  useEffect(() => {
    server.reply(answer);
    addresses.markStale({ pluginId: notes.pluginId });
  }, [addresses, answer, server]);

  const blankRoot = usePluginPageRoot({ ...blank, sessionId });

  return (
    <>
      <Text>{filled.length > 0 ? cardDrawn : noCard}</Text>
      {blankRoot && drawsNothing(blankRoot) && <Text>{blankAnswered}</Text>}
    </>
  );
}

const button = (label: string, onPress: () => void): ReactElement => (
  <Pressable accessibilityRole="button" onPress={onPress}>
    <Text>{label}</Text>
  </Pressable>
);

// A Session that stays open while the Plugin's answer changes, with the Inspector tab the card owns.
function Harness(): ReactElement {
  const [sessionId] = useState(nextSessionId);
  const [answer, setAnswer] = useState<Answer>('waiting');
  const [generation, setGeneration] = useState(0);
  const [declared, setDeclared] = useState(true);
  const panels = useSessionPanels(declared ? [cardKey] : [], sessionId);

  return (
    <>
      <MountedCards
        key={generation}
        sessionId={sessionId}
        answer={answer}
        declared={declared}
        closeTab={panels.close}
      />
      <Text>{panels.state.tabs.includes(cardKey) ? tabOpen : tabClosed}</Text>
      {button(fill, () => setAnswer('filled'))}
      {button('Empty', () => setAnswer('empty'))}
      {button('Wait and remount', () => {
        setAnswer('waiting');
        setGeneration((count) => count + 1);
      })}
      {button('Remove declaration', () => setDeclared(false))}
      {button('Open tab', () => panels.select(cardKey))}
      {button('Remount', () => setGeneration((count) => count + 1))}
      {button('Empty and remount', () => {
        setAnswer('empty');
        setGeneration((count) => count + 1);
      })}
    </>
  );
}

function CardText({ opening }: { opening: PageOpening }): ReactElement {
  const root = usePluginPageRoot(opening);

  const title = root?.props.children;

  return <Text>{typeof title === 'string' ? title : ''}</Text>;
}

function TwoCards({
  sessionId,
  server,
}: Pick<CardsProps, 'sessionId'> & { server: CardServer }): ReactElement {
  const addresses = useMockPageAddresses();
  const primary = { ...notes, sessionId };
  const secondary = { ...other, sessionId };

  const { filled } = useWorkbenchCardPages([
    { key: cardKey, opening: primary },
    { key: 'other', opening: secondary },
  ]);

  return (
    <>
      {filled.includes(cardKey) && <CardText opening={primary} />}
      {filled.includes('other') && <CardText opening={secondary} />}
      {button(updateFirstCard, () => {
        server.reply('updated');
        addresses.markStale({ pluginId: notes.pluginId });
      })}
    </>
  );
}

const meta = {
  title: 'Tests/Screens/Sessions/Session/PluginCardPages',
  render: (): ReactElement => <Harness />,
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const ACardComesInAndGoesWithItsTabWhileTheSessionStaysOpen: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(blankAnswered)).toBeVisible();
    await expect(canvas.getByText(noCard)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: fill }));
    await expect(await canvas.findByText(cardDrawn)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Open tab' }));
    await expect(await canvas.findByText(tabOpen)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Empty' }));
    await expect(await canvas.findByText(noCard)).toBeVisible();
    await expect(await canvas.findByText(tabClosed)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: fill }));
    await expect(await canvas.findByText(cardDrawn)).toBeVisible();
    await expect(canvas.getByText(tabClosed)).toBeVisible();
  },
};

export const AFirstEmptyAnswerAfterARemountClosesTheTab: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: fill }));
    await userEvent.click(canvas.getByRole('button', { name: 'Open tab' }));
    await expect(await canvas.findByText(tabOpen)).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Empty and remount' }),
    );
    await expect(await canvas.findByText(tabClosed)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: fill }));
    await expect(await canvas.findByText(cardDrawn)).toBeVisible();
    await expect(canvas.getByText(tabClosed)).toBeVisible();
  },
};

export const ACardStillWaitingKeepsItsTab: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open tab' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Remount' }));
    await expect(canvas.getByText(noCard)).toBeVisible();
    await expect(canvas.getByText(tabOpen)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: fill }));
    await expect(await canvas.findByText(cardDrawn)).toBeVisible();
    await expect(canvas.getByText(tabOpen)).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Wait and remount' }),
    );
    await expect(canvas.getByText(noCard)).toBeVisible();
    await expect(canvas.getByText(tabOpen)).toBeVisible();
  },
};

export const ARemovedDeclarationTakesItsCardOutOfTheWorkbench: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: fill }));
    await expect(await canvas.findByText(cardDrawn)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Open tab' }));
    await expect(canvas.getByText(tabOpen)).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Remove declaration' }),
    );
    await expect(await canvas.findByText(noCard)).toBeVisible();
    await expect(canvas.getByText(tabClosed)).toBeVisible();
  },
};

export const OnlyTheChangedCardRendersAgain: Story = {
  render: (): ReactElement => (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <MountedCards sessionId="two-cards" answer="filled" twoCards />
    </Profiler>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText('A note')).toBeVisible();
    await expect(await canvas.findByText(otherText)).toBeVisible();

    const counts = await renders.during(canvasElement, async () => {
      await userEvent.click(
        canvas.getByRole('button', { name: updateFirstCard }),
      );
      await expect(await canvas.findByText(updatedText)).toBeVisible();
    });

    await expect(canvas.getByText(otherText)).toBeVisible();
    await expect(counts.CardText?.updates).toEqual([
      { opening: { ...notes, sessionId: 'two-cards' } },
    ]);
  },
};

const phoneRows = (lines: readonly PluginCardLine[]): WorkbenchRow[] =>
  lines.map(({ title, value }) => ({ key: title, label: title, value }));

const primaryRows = fn(phoneRows);

const secondaryRows = fn(phoneRows);

function PhoneCardSheet({ server }: { server: CardServer }): ReactElement {
  const [open, setOpen] = useState(true);
  const addresses = useMockPageAddresses();
  const sessionId = 'phone-cards';
  const primary = { ...notes, sessionId };
  const secondary = { ...other, sessionId };

  useWorkbenchCardPages([
    { key: cardKey, opening: primary },
    { key: 'other', opening: secondary },
  ]);

  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      label={phoneSheetLabel}
      bottomEdge
    >
      <Sheet.Screen name="workbench" title={phoneSheetLabel}>
        {button(updateFirstCard, () => {
          server.reply('updated');
          addresses.markStale({ pluginId: notes.pluginId });
        })}
        <WorkbenchOverview
          groups={[
            {
              key: cardKey,
              title: 'First card',
              rows: [],
              pageRows: { opening: primary, rows: primaryRows },
            },
            {
              key: 'other',
              title: 'Second card',
              rows: [],
              pageRows: { opening: secondary, rows: secondaryRows },
            },
          ]}
          onVisit={() => {}}
        />
      </Sheet.Screen>
    </Sheet>
  );
}

function PhoneCards(): ReactElement {
  const [server] = useState(() => new CardServer('filled'));

  return (
    <MockPageDraws draw={server.draw}>
      <PhoneCardSheet server={server} />
    </MockPageDraws>
  );
}

export const PhoneWorkbenchKeepsUnrelatedCardRows: Story = {
  beforeEach: () => settleLayout('phone'),
  render: (): ReactElement => <PhoneCards />,
  play: async () => {
    const sheet = within(
      await screen.findByRole('dialog', { name: phoneSheetLabel }),
    );

    await expect(await sheet.findByText('A note')).toBeVisible();
    await expect(await sheet.findByText(otherText)).toBeVisible();
    primaryRows.mockClear();
    secondaryRows.mockClear();
    await userEvent.click(sheet.getByRole('button', { name: updateFirstCard }));
    await expect(await sheet.findByText(updatedText)).toBeVisible();
    await expect(sheet.getByText(otherText)).toBeVisible();
    await expect(primaryRows).toHaveBeenCalledWith([{ title: updatedText }]);
    await expect(secondaryRows).not.toHaveBeenCalled();
  },
};
