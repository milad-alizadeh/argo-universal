import type { ChangeStageProps } from '../change-stage/change-stage';
import type { ListedSessionInfo } from './session-row-props';

export interface SessionRowMetadataProps {
  session: ListedSessionInfo;
  selected: boolean;
  pullRequest?: ChangeStageProps;
}
