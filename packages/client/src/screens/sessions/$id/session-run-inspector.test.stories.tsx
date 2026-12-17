import { terminalColumns } from '@repo/contracts';
import { Button } from '@repo/kit/primitives/actions/button';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState, type ReactElement } from 'react';
import { View } from 'react-native';
import { expect, fn, waitFor, within } from 'storybook/test';
import { userEvent as browserKeys } from 'vitest/browser';
import {
  RunInspector,
  runIsActive,
  RunTerminal,
  type RunOutputSource,
} from '#features/sessions';
import {
  outputText,
  recordRun,
  runActions,
  webRun,
} from './session-run-inspector-fixtures';

const terminalRegion = { name: 'web Terminal' };

const typeInRun = fn<(input: string) => Promise<void> | void>();

const resizeRun = fn<(columns: number, rows: number) => void>();

const meta = {
  title: 'Tests/Screens/Sessions/Session/RunInspector',
  render: (): ReactElement => (
    <View className="h-160 w-frame-list">
      <RunInspector
        run={webRun}
        controls={{
          ...runActions,
          renderTerminal: (run) => (
            <RunTerminal
              name={run.name}
              interactive={runIsActive(run)}
              connected
              listen={recordRun}
              onInput={typeInRun}
              onResize={resizeRun}
            />
          ),
        }}
      />
    </View>
  ),
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const ReplaysOutputAndSendsKeystrokes: Story = {
  play: async ({ canvas, userEvent }) => {
    const terminal = within(canvas.getByRole('region', terminalRegion));

    await waitFor(() => expect(terminal.getByText(outputText)).toBeVisible());

    const input = terminal.getByRole('textbox');
    input.focus();

    await userEvent.keyboard('r');

    await expect(typeInRun).toHaveBeenCalledWith('r');
    await expect(
      canvas.getByRole('link', { name: 'http://localhost:3100' }),
    ).toHaveAttribute('href', 'http://localhost:3100');
  },
};

export const FitsTheViewportAndWaitsForTheEarlierKeystroke: Story = {
  play: async ({ canvas, userEvent }) => {
    const firstSend = Promise.withResolvers<void>();

    typeInRun.mockClear();
    typeInRun.mockImplementationOnce(() => firstSend.promise);

    const terminal = within(canvas.getByRole('region', terminalRegion));

    const input = terminal.getByRole('textbox');

    await waitFor(async () => {
      const dimensions = resizeRun.mock.lastCall;

      await expect(dimensions?.[0]).toBeLessThan(terminalColumns);
      await expect(dimensions?.[1]).toBeGreaterThan(0);
    });
    input.focus();

    await userEvent.keyboard('rs');

    await expect(typeInRun.mock.calls).toEqual([['r']]);

    firstSend.resolve();

    await waitFor(() => expect(typeInRun.mock.calls).toEqual([['r'], ['s']]));
  },
};

const resumedText = 'Connection restored';

const replay = fn<RunOutputSource>((cursor, receive) => {
  // A socket can replay the original response before delivering new bytes.
  const stop = recordRun(undefined, receive);

  if (cursor)
    receive({
      cursor: { ...cursor, offset: cursor.offset + resumedText.length },
      data: btoa(resumedText),
    });

  return stop;
});

function ReconnectTerminal(): ReactElement {
  const [connected, setConnected] = useState(true);

  return (
    <View className="h-160 w-frame-list">
      <Button
        label={connected ? 'Disconnect' : 'Reconnect'}
        onPress={() => setConnected(!connected)}
      />
      <RunTerminal
        name={webRun.name}
        interactive={runIsActive(webRun)}
        connected={connected}
        listen={replay}
        onInput={typeInRun}
        onResize={resizeRun}
      />
    </View>
  );
}

export const ResumesWithoutRepeatingTheRecording: Story = {
  render: ReconnectTerminal,
  play: async ({ canvas, userEvent }) => {
    const terminal = within(canvas.getByRole('region', terminalRegion));

    await terminal.findByText(outputText);
    await userEvent.click(canvas.getByRole('button', { name: 'Disconnect' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Reconnect' }));

    await expect(await terminal.findByText(resumedText)).toBeVisible();
    await expect(terminal.getAllByText(outputText)).toHaveLength(1);
  },
};

// Turbo's TUI turns on any-motion mouse reports, so xterm reports every cell the pointer crosses.
const tuiText = 'a#dev';

const tuiRecording = `\u001b[?1049h\u001b[?1003h\u001b[?1006h${tuiText}`;

const recordTui: RunOutputSource = (_cursor, receive) => {
  receive({
    cursor: { runId: 'tui-fixture', offset: tuiRecording.length },
    data: btoa(tuiRecording),
  });

  return (): void => {};
};

function TuiTerminal(): ReactElement {
  return (
    <View className="h-160 w-frame-list">
      <RunTerminal
        name={webRun.name}
        interactive
        connected
        listen={recordTui}
        onInput={typeInRun}
        onResize={resizeRun}
      />
    </View>
  );
}

const pointerMoves = 40;

export const SendsKeysAfterMouseReportsInOneWrite: Story = {
  render: TuiTerminal,
  play: async ({ canvas, userEvent }) => {
    const firstSend = Promise.withResolvers<void>();

    typeInRun.mockClear();
    typeInRun.mockImplementationOnce(() => firstSend.promise);

    const region = canvas.getByRole('region', terminalRegion);

    await within(region).findByText(tuiText);

    // xterm gives its drawn screen no role, and it reads mouse reports from DOM events on it.
    const screen = region.querySelector('.xterm-screen');

    if (!screen) throw new Error('The terminal drew no screen');

    const box = screen.getBoundingClientRect();

    within(region).getByRole('textbox').focus();
    await userEvent.keyboard('x');

    for (let move = 0; move < pointerMoves; move += 1)
      screen.dispatchEvent(
        new MouseEvent('mousemove', {
          bubbles: true,
          clientX: box.left + 4 + move * 8,
          clientY: box.top + 8,
        }),
      );

    // A real key press: xterm reads arrow keys from keydown, which a synthetic event does not drive.
    await browserKeys.keyboard('{ArrowDown}');

    firstSend.resolve();

    await waitFor(() => expect(typeInRun).toHaveBeenCalledTimes(2));

    const queued = typeInRun.mock.lastCall?.[0] ?? '';
    const mouseReports = queued.split('\u001b[<').length - 1;

    await expect(mouseReports).toBeGreaterThan(pointerMoves / 2);
    await expect(queued.endsWith('\u001b[B')).toBe(true);
  },
};

// xterm.js does not scroll on touch, so on a phone a swipe did nothing (#2708).
const scrollbackLines = Array.from(
  { length: 120 },
  (_, line) => `line ${line + 1}`,
);

const scrollbackRecording = `${scrollbackLines.join('\r\n')}\r\n`;

const recordScrollback: RunOutputSource = (_cursor, receive) => {
  receive({
    cursor: { runId: 'scrollback-fixture', offset: scrollbackRecording.length },
    data: btoa(scrollbackRecording),
  });

  return (): void => {};
};

function PhoneTerminal({ listen }: { listen: RunOutputSource }): ReactElement {
  return (
    <View className="h-160 w-frame-list">
      <RunTerminal
        name={webRun.name}
        interactive
        connected
        compact
        listen={listen}
        onInput={typeInRun}
        onResize={resizeRun}
      />
    </View>
  );
}

// A phone reports a swipe as many small moves.
function swipe(screen: Element, distance: number): void {
  const box = screen.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const startY = distance > 0 ? box.top + 8 : box.bottom - 8;
  const steps = 20;

  const touch = (type: string, y: number): void => {
    const point = new Touch({
      identifier: 1,
      target: screen,
      clientX: x,
      clientY: y,
    });

    screen.dispatchEvent(
      new TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        touches: type === 'touchend' ? [] : [point],
        changedTouches: [point],
      }),
    );
  };

  touch('touchstart', startY);

  for (let step = 1; step <= steps; step += 1)
    touch('touchmove', startY + (distance * step) / steps);

  touch('touchend', startY + distance);
}

function drawnScreen(region: HTMLElement): Element {
  // xterm gives its drawn screen no role; touches land on it.
  const screen = region.querySelector('.xterm-screen');

  if (!screen) throw new Error('The terminal drew no screen');

  return screen;
}

export const SwipeScrollsTheScrollback: Story = {
  render: () => <PhoneTerminal listen={recordScrollback} />,
  play: async ({ canvas }) => {
    const region = canvas.getByRole('region', terminalRegion);
    const terminal = within(region);
    const last = scrollbackLines.at(-1) ?? '';

    // The drawn rows and the screen reader's rows both carry each line's text.
    await terminal.findAllByText(last);
    await expect(terminal.queryAllByText('line 1')).toEqual([]);

    swipe(drawnScreen(region), drawnScreen(region).clientHeight);

    await waitFor(() => expect(terminal.queryAllByText(last)).toEqual([]));

    swipe(drawnScreen(region), -drawnScreen(region).clientHeight);

    await expect(await terminal.findAllByText(last)).not.toEqual([]);
  },
};

export const SwipeSendsTheWheelToAProgramTrackingTheMouse: Story = {
  render: () => <PhoneTerminal listen={recordTui} />,
  play: async ({ canvas }) => {
    typeInRun.mockClear();

    const region = canvas.getByRole('region', terminalRegion);

    await within(region).findByText(tuiText);

    swipe(drawnScreen(region), -drawnScreen(region).clientHeight / 2);

    await waitFor(() => expect(typeInRun).toHaveBeenCalled());

    const sent = typeInRun.mock.calls.map(([text]) => text).join('');

    // SGR mouse reports: button 65 is the wheel scrolling down, 64 up.
    await expect(sent).toContain('\u001b[<65;');
    await expect(sent).not.toContain('\u001b[<64;');
  },
};

// A full-screen program that does not track the mouse has no scrollback; xterm turns the wheel into arrow keys for it.
const pagerText = 'pager';

const pagerRecording = `\u001b[?1049h${pagerText}`;

const recordPager: RunOutputSource = (_cursor, receive) => {
  receive({
    cursor: { runId: 'pager-fixture', offset: pagerRecording.length },
    data: btoa(pagerRecording),
  });

  return (): void => {};
};

export const SwipeSendsArrowKeysOnTheAlternateScreen: Story = {
  render: () => <PhoneTerminal listen={recordPager} />,
  play: async ({ canvas }) => {
    typeInRun.mockClear();

    const region = canvas.getByRole('region', terminalRegion);

    await within(region).findAllByText(pagerText);

    swipe(drawnScreen(region), -drawnScreen(region).clientHeight / 2);

    await waitFor(() => expect(typeInRun).toHaveBeenCalled());

    const sent = typeInRun.mock.calls.map(([text]) => text).join('');

    await expect(sent).toContain('\u001b[B');
    await expect(sent).not.toContain('\u001b[A');
  },
};

// xterm forces a selection past a program's mouse reports with Option on a Mac and with Shift elsewhere.
const selectsWithOption = navigator.platform.toLowerCase().includes('mac');

function modifierDragAcrossFirstRow(screen: Element): void {
  const box = screen.getBoundingClientRect();
  const clientY = box.top + 6;

  // xterm starts a selection only on a single click, which a synthetic event reports as `detail: 1`.
  const mouse = (type: string, clientX: number): void => {
    screen.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        buttons: 1,
        detail: 1,
        clientX,
        clientY,
        altKey: selectsWithOption,
        shiftKey: !selectsWithOption,
      }),
    );
  };

  mouse('mousedown', box.left + 2);

  for (let x = box.left + 2; x < box.left + 120; x += 10) mouse('mousemove', x);

  mouse('mouseup', box.left + 120);
}

// ⌘C reaches xterm as a copy event on its focused input.
function copy(region: HTMLElement): string {
  const clipboardData = new DataTransfer();

  within(region)
    .getByRole('textbox')
    .dispatchEvent(
      new ClipboardEvent('copy', {
        bubbles: true,
        cancelable: true,
        clipboardData,
      }),
    );

  return clipboardData.getData('text/plain');
}

// A program tracking the mouse, such as Turbo's TUI, gets the plain drag; the platform's modifier still selects its text to copy.
export const ModifierDragCopiesFromAProgramTrackingTheMouse: Story = {
  render: TuiTerminal,
  play: async ({ canvas }) => {
    const region = canvas.getByRole('region', terminalRegion);

    await within(region).findByText(tuiText);
    typeInRun.mockClear();

    modifierDragAcrossFirstRow(drawnScreen(region));

    await expect(copy(region)).toContain(tuiText);
    // The drag selected instead of reaching the program as mouse reports.
    await expect(typeInRun).not.toHaveBeenCalled();
  },
};
