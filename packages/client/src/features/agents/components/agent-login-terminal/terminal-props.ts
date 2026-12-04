import type {
  AgentAuthTerminalFrame,
  AgentAuthTerminalInput,
} from '@repo/contracts';
import type { TerminalAppearance } from './terminal-appearance';

export type TerminalReaderProps = {
  appearance?: TerminalAppearance;
  enabled: boolean;
  onRead: (cursor: number) => Promise<AgentAuthTerminalFrame | null>;
  onInput: (input: AgentAuthTerminalInput) => Promise<void>;
  onFailure: (message: string) => Promise<void>;
};

export type ListenTerminalOutput = (
  cursor: number,
  receive: (frame: AgentAuthTerminalFrame) => void,
  fail: () => void,
) => () => void;

export type LoginTerminalProps = Omit<TerminalReaderProps, 'onRead'> & {
  onOutput: ListenTerminalOutput;
};
