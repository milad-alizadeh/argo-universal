// Consent, sign-in, presence and App plumbing stay hand-written (ADR-0044).
const retained = new Map<string, readonly string[]>([
  [
    'sessions/router.ts',
    ['markSeen', 'open', 'answerPermission', 'answerElicitation'],
  ],
  [
    'agents/auth/router.ts',
    ['authenticate', 'cancelAuthenticate', 'authTerminalInput'],
  ],
  // Trusting a folder for Cursor is the owner's consent: an Agent that could trust its own folder would make Cursor's prompt theatre, so it is not an Operation.
  ['agents/trust/router.ts', ['trustCursorFolder']],
  ['plugins/accounts/router.ts', ['choose', 'grant', 'signOut']],
  // A Loader page's tap runs the Plugin's declared Operation through the registry's own checks (ADR-0050); only the App's transport to it is hand-written, as an App's report of a Replaceable Slot it failed to draw is.
  ['plugins/router.ts', ['renderFailed', 'run']],
  // The Paired App syncs its provider credential and delivery mode after Device opt-in (ADR-0044, ADR-0075).
  [
    'notifications/router.ts',
    ['attention', 'acknowledge', 'setPushRegistration'],
  ],
  /*
   * A desktop App answers the capture request the Server sent it over its own Connection: App plumbing, and only the
   * Connection that was asked can answer. An App says which Session its Screen share is with, for its own Connection
   * only, and the Server forgets it when that Connection closes.
   */
  ['screen-sight/router.ts', ['answer', 'share']],
  ['chart-preview/router.ts', ['answer']],
  // An App reports diagnostics for a Conversation it placed. The Server verifies the owning App before logging the report.
  ['conversation/router.ts', ['diagnostics']],
  ['blob/router.ts', ['upload']],
  // How the Server Device runs is the owner's alone: ADR-0044's exception for what is the user's alone, which ADR-0045 extends. Staying out of the registry means no Agent can reach it as an Operation, and `serverDeviceProcedure` refuses every Paired Device (#1497); neither stops an Agent that reaches loopback tRPC as the Server Device, which is #1696.
  ['system/router.ts', ['setKeepRunning']],
  /*
   * A paired App returns the answer to the origin Engine and carries the Operation to the destination Engine. It also
   * carries Follow-through outcomes home and acknowledges them (ADR-0071); as Operations, an Agent could queue text in
   * any starter or drop another Session's outcomes.
   */
  [
    'operations/router.ts',
    [
      'run',
      'wait',
      'pairedReply',
      'runForwarded',
      'acknowledgeRemoteOutcomes',
      'acceptRemoteOutcomes',
    ],
  ],
  // Deciding who can reach the Server is the owner's alone (ADR-0045), so it is not an Operation and has no tier: no Agent can reach it as an Operation. That is not the same as being out of an Agent's reach, because an Agent's Session runs on the Server Device, whose loopback tRPC `serverDeviceProcedure` admits (#1497) until #1696 shuts the plain-HTTP door.
  ['network-access/router.ts', ['setLocalAccess']],
  // Minting a Pairing Ticket, revoking one, and allowing or declining a Device are the owner's consent itself (ADR-0045): an Agent that could mint one would make the pair sheet's prompt theatre, so none of them is an Operation.
  ['pairing/router.ts', ['mint', 'revoke', 'allow', 'decline']],
  /*
   * A managed MCP server's broker forwards the Agent's own tool call over the control connection (ADR-0065): it is
   * that Agent's tool, not an Operation, and the Server checks every call against what it has connected now.
   * As an Operation it would be in every Agent's catalog, reachable without a Session's own broker token.
   */
  ['mcp/router.ts', ['callTool']],
  // Unpairing is taking access away, the owner's consent undone (ADR-0045): the Server Device removes any Paired Device, and a Paired Device removes only itself. An Agent that could unpair would let it cut off the owner's own phone, so neither is an Operation.
  ['devices/router.ts', ['unpair', 'unpairSelf']],
]);

export function permittedMutation(file: string, name: string): boolean {
  const relative = file.replace(/^packages\/engine\/src\//, '');

  const names = retained.get(relative) ?? [];

  return names.includes(name);
}
