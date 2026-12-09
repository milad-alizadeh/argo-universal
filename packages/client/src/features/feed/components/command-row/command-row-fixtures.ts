import { shellScriptPermission } from '../../../requests/components/permission-request/permission-request-fixtures';
import {
  commandNow,
  failedCommand,
  longOutputCommand,
  runningCommand,
  stoppedCommand,
} from '../tool-call.mocks';
import type { CommandRowProps } from './command-row';

export const runningCommandRow = {
  row: runningCommand,
  now: commandNow,
} satisfies CommandRowProps;

export const completedCommandRow = {
  row: longOutputCommand,
  initialOpen: true,
} satisfies CommandRowProps;

export const failedCommandRow = {
  row: failedCommand,
  initialOpen: true,
} satisfies CommandRowProps;

export const stoppedCommandRow = {
  row: stoppedCommand,
  initialOpen: true,
} satisfies CommandRowProps;

// A settled command whose title is the whole multi-line script a Permission request can carry.
export const longTitleCommandRow = {
  row: {
    ...longOutputCommand,
    title: shellScriptPermission.request.title,
  },
  initialOpen: false,
} satisfies CommandRowProps;
