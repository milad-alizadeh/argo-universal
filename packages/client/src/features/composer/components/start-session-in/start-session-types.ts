import type { ProjectInfo } from '@repo/contracts';
import type { StartServerOption } from '#features/servers';
import type { ComposerConfigurationProps } from '../composer-configuration/composer-configuration';

export interface StartSessionInProps {
  serverName: string;
  serverConnected: boolean;
  // Every Server New Session can start on; the choice shows only where there is more than one.
  servers: StartServerOption[];
  serverId: string;
  onServerChange: (serverId: string) => void;
  projects: ProjectInfo[];
  projectId: string;
  onProjectChange: (projectId: string) => void;
  checkout: ComposerConfigurationProps['checkout'];
  disabled?: boolean;
}

export interface StartSessionLayout {
  props: StartSessionInProps;
  wide: boolean;
}
