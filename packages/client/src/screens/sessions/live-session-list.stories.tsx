import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type ReactElement, useState } from 'react';
import type { SessionsView } from '#features/sessions';
import {
  longPairedServerName,
  type ServerAttention,
  TwoServerSessionListPreview,
  twoServerFixture,
} from '../../../mocks/sessions/two-server-session-list.mocks';

// Each Server's answers are mocked at its tRPC link (ADR-0010), so the list reads them as it reads real ones.
const meta = {
  title: 'Screens/Sessions/LiveSessionList',
  parameters: { screenPreview: true },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

function TwoServers({ view }: { view?: SessionsView }): ReactElement {
  const [fixture] = useState(twoServerFixture);

  return <TwoServerSessionListPreview fixture={fixture} view={view} />;
}

// The App holds a Connection to a MacBook Pro and a Mac mini: both Macs' Sessions, each Mac's under its Projects.
export const BothMacs: Story = { render: () => <TwoServers /> };

// Both Macs' Sessions as one list, the newest first whichever Mac it runs on.
export const BothMacsInOneList: Story = {
  render: () => <TwoServers view={{ group: 'none', status: 'active' }} />,
};

function LongServerName({
  attention,
}: {
  attention: ServerAttention;
}): ReactElement {
  const [fixture] = useState(twoServerFixture);

  return (
    <TwoServerSessionListPreview
      fixture={fixture}
      pairedPhone
      pairedServerName={longPairedServerName}
      attention={attention}
    />
  );
}

// On a phone, a paired Server's long name ends in an ellipsis inside its tab.
export const LongPairedServerName: Story = {
  render: () => <LongServerName attention="none" />,
};

export const PairedServerNeedsAttention: Story = {
  render: () => <LongServerName attention="paired" />,
};

// Both Servers carry an attention dot; each dot stays in the strip and the long name still truncates.
export const EveryServerNeedsAttention: Story = {
  render: () => <LongServerName attention="every" />,
};
