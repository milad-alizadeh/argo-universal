import { useRememberedChoice } from '../../../lib/product/remembered-choice';

type RememberedAgent = {
  agent: string | undefined;
  select: (id: string) => void;
};

// The Agent this Device last opened a Session with on the Server.
export function useRememberedAgent(): RememberedAgent {
  const { chosen, remember } = useRememberedChoice('selected-agent');

  return { agent: chosen, select: remember };
}
