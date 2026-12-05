import { createRejectionCounter } from '@repo/machine-log';

const rejections = createRejectionCounter('git');

// Reports and counts a git answer this package does not recognise, without throwing.
export const reportResponse = (
  what: string,
  detail?: string | { path: string; stat: string },
): void => {
  rejections.report(`rejected ${what} response`, detail);
};

// Reports and counts a git answer this package does not recognise, then throws.
export const rejectResponse = (what: string, detail?: string): never => {
  reportResponse(what, detail);
  throw new Error(`Unrecognised git ${what} response`);
};
