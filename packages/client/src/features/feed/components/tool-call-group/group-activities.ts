import type { LiveHeader, ToolCallUpdate } from '@repo/contracts';
import { toolCallFacts } from '../../view/feed-row-facts';
import type { FeedActivity, FeedGroup } from '../../view/feed-view';
import { groupTitle } from '../../view/group-title';
import { toolCallTitle } from '../../view/tool-call-title';

type LiveToolCall = Extract<FeedGroup, { state: 'open' }>['live'];

type FeedExploration = Extract<FeedActivity, { type: 'exploration' }>;

export const activityKey = (activity: FeedActivity): string =>
  activity.type === 'exploration' ? activity.id : activity.row.id;

const openLive = (group: FeedGroup): LiveToolCall =>
  group.state === 'open' ? group.live : undefined;

function activityCalls(activity: FeedActivity): ToolCallUpdate[] {
  if (activity.type === 'exploration') return activity.toolCalls;

  return activity.type === 'tool_call' ? [activity.row] : [];
}

const groupCalls = (group: FeedGroup): ToolCallUpdate[] =>
  group.items.flatMap(activityCalls);

export const groupSummary = (group: FeedGroup): string =>
  group.state === 'settled' ? group.title : groupTitle(groupCalls(group));

function headerCall(group: FeedGroup): LiveToolCall {
  const header = group.liveHeader;

  return header ? matchingHeaderCall(group, header) : undefined;
}

function matchingHeaderCall(
  group: FeedGroup,
  header: LiveHeader,
): LiveToolCall {
  const live = callForSource(group, header.source);

  if (!live) return undefined;

  return namesCall(group, header, live) ? live : undefined;
}

function namesCall(
  group: FeedGroup,
  header: LiveHeader,
  live: NonNullable<LiveToolCall>,
): boolean {
  if (toolCallFacts(live.toolCall).operation) return true;

  const title = toolCallTitle(
    live.toolCall,
    live.awaitingApproval,
    group.state === 'settled',
  );

  return header.text.trim() === title.trim();
}

function callForSource(
  group: FeedGroup,
  source: LiveHeader['source'],
): LiveToolCall {
  if (source.type !== 'tool_call') return undefined;

  const toolCall = groupCalls(group).find(
    (row) => row.toolCallId === source.toolCallId,
  );

  return toolCall
    ? { toolCall, awaitingApproval: callAwaitsApproval(group, toolCall) }
    : undefined;
}

function callAwaitsApproval(group: FeedGroup, row: ToolCallUpdate): boolean {
  const live = openLive(group);

  return live?.toolCall.id === row.id && live.awaitingApproval;
}

function mayTitleHeader(
  group: FeedGroup,
  live: NonNullable<LiveToolCall>,
): boolean {
  return leadsGroup(group, live.toolCall.id) && !live.awaitingApproval;
}

export function liveHeaderOf(group: FeedGroup): LiveHeader | undefined {
  const live = headerCall(group);

  if (live && !mayTitleHeader(group, live)) return undefined;

  return group.liveHeader;
}

// The Tool call the live header names, wherever it sits in the group.
export function headerToolCall(group: FeedGroup): ToolCallUpdate | undefined {
  const header = group.liveHeader;

  if (!header) return undefined;

  return callForSource(group, header.source)?.toolCall;
}

export const liveToolCall = (group: FeedGroup): LiveToolCall =>
  group.liveHeader ? headerCall(group) : openLive(group);

const awaitsApproval = (group: FeedGroup): boolean =>
  openLive(group)?.awaitingApproval === true;

// The duration shows while the group runs, unless its live Tool call waits for approval or the live header carries the time.
export const showsDuration = (group: FeedGroup): boolean =>
  group.state === 'open' && !liveHeaderOf(group) && !awaitsApproval(group);

function explorationWithout(
  activity: FeedExploration,
  liveId: string,
): FeedActivity[] {
  const remaining = activity.toolCalls.filter((row) => row.id !== liveId);

  return remaining.length ? [{ ...activity, toolCalls: remaining }] : [];
}

const isLiveToolCall = (activity: FeedActivity, liveId: string): boolean =>
  activity.type === 'tool_call' && activity.row.id === liveId;

function genericOutput(
  row: Extract<FeedActivity, { type: 'tool_call' }>['row'],
): boolean {
  return [
    row.content.length > 0,
    row.rawInput != null,
    row.rawOutput != null,
  ].some(Boolean);
}

// Any available detail stays visible under the live title, whatever the Tool call's semantic kind.
function liveDetail(activity: FeedActivity): boolean {
  return activity.type === 'tool_call' && genericOutput(activity.row);
}

function keepActivity(activity: FeedActivity, liveId: string): boolean {
  return !isLiveToolCall(activity, liveId) || liveDetail(activity);
}

function activityWithout(
  activity: FeedActivity,
  liveId: string,
): FeedActivity[] {
  if (activity.type === 'exploration')
    return explorationWithout(activity, liveId);

  return keepActivity(activity, liveId) ? [activity] : [];
}

const drawnActivities = (group: FeedGroup): FeedActivity[] =>
  group.items.filter((activity) => activity.type !== 'thought');

const drawsOnlyLive = (activity: FeedActivity, liveId: string): boolean =>
  activity.type === 'exploration'
    ? activity.toolCalls.every((row) => row.id === liveId)
    : isLiveToolCall(activity, liveId);

/*
 * The group's title owns its live Tool call only while that call is the group's first row,
 * so the call's detail sits right under the title. Behind other rows it is a row of its own (#2044).
 */
function leadsGroup(group: FeedGroup, liveId: string): boolean {
  const first = drawnActivities(group)[0];

  return first ? drawsOnlyLive(first, liveId) : true;
}

export function titledLiveCall(group: FeedGroup): LiveToolCall {
  const live = liveToolCall(group);

  if (!live) return undefined;

  return leadsGroup(group, live.toolCall.id) ? live : undefined;
}

/*
 * The call an open group's disclosure is titled by: its newest running call, wherever it sits, as
 * Codex titles its active cell "Running …". A Live header that says something else, such as a
 * thought, titles the group instead, and then only a call it names and that leads the group counts.
 */
export function headerLiveCall(group: FeedGroup): LiveToolCall {
  const titled = titledLiveCall(group);

  if (liveHeaderOf(group)) return titled;

  return titled ?? openLive(group);
}

/*
 * The call whose body the group's disclosure owns: the one its title names, only while that call leads the group, so the
 * body sits right under the title. Behind other rows the call keeps its own row and header (#2044, #2837).
 */
export function bodyLiveCall(group: FeedGroup): LiveToolCall {
  const live = headerLiveCall(group);

  return live && leadsGroup(group, live.toolCall.id) ? live : undefined;
}

// The call whose body the group's title owns says its title once: its row leaves the list but for any detail, which draws without a title.
export function visibleActivities(group: FeedGroup): FeedActivity[] {
  const live = bodyLiveCall(group);
  const drawn = drawnActivities(group);

  if (!live) return drawn;

  return drawn.flatMap((activity) =>
    activityWithout(activity, live.toolCall.id),
  );
}
