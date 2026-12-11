import type { OperationExecution } from '@repo/contracts/operations';
import type { OperationInputRow } from '@repo/contracts/operations/control';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { z } from 'zod';
import type { OperationParams, OperationTokenResult } from './implementations';

// What an Operation answers or records: its own result, the Operations it listed, or the work it started.
type OperationOutput =
  | OperationParams
  | OperationTokenResult
  | OperationInputRow[]
  | OperationExecution;

// As the wire carries it: a parsed or live value may hold `undefined` fields, which JSON leaves out.
export const wireJson = (value: OperationOutput): Json =>
  z.json().parse(JSON.parse(JSON.stringify(value)));
