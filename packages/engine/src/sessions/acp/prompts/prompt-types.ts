import type {
  PromptRequest,
  PromptResponse,
} from '@agentclientprotocol/sdk/unstable';

// The machine names the prompt's shape here, so only the translator imports the SDK.
export type AcpPromptRequest = PromptRequest;

export type AcpPromptResponse = PromptResponse;
