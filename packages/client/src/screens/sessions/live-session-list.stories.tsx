import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type ReactElement, useState } from 'react';
import {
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

function TwoServers(): ReactElement {
  const [fixture] = useState(twoServerFixture);

  return <TwoServerSessionListPreview fixture={fixture} />;
}

// The App holds a Connection to a MacBook Pro and a Mac mini: both Macs' Sessions in one list, newest first.
export const BothMacs: Story = { render: () => <TwoServers /> };
