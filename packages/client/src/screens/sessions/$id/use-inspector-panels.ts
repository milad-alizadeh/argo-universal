import { type SessionPanels, useSessionPanels } from '#features/sessions';
import {
  offeredSessionPanels,
  type SessionInspectorContent,
} from './session-inspector';

export function useInspectorPanels(
  content: SessionInspectorContent,
  inspectorPanels?: SessionPanels,
): SessionPanels {
  const panels = useSessionPanels(offeredSessionPanels(content));

  return inspectorPanels ?? panels;
}
