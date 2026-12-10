import {
  configurationChoices,
  isModelOption,
  type FeedUpdate,
  type SessionConfigOption,
} from '@repo/contracts';
import type { FeedEvent } from '../../feed';
import type { AgentConfigValue } from './values';

export type ConfigReplacement = {
  configId: string;
  name: string;
  previous: AgentConfigValue['value'];
  replacement: AgentConfigValue['value'];
};

type ParsedValue = {
  base: string;
  params: Map<string, string>;
};

const parameterizedPattern = /^([^\[]+)\[([^\]]*)\]$/;
const versionTokenPattern =
  /^(?:v?\d+(?:\.\d+)*|\d{6,8}|\d+[km]|latest|preview|beta|alpha|rc\d*)$/;

function parseValue(value: string): ParsedValue {
  const match = parameterizedPattern.exec(value);

  if (!match) return { base: value, params: new Map() };

  const params = new Map<string, string>();

  for (const entry of match[2]!.split(',')) {
    const separator = entry.indexOf('=');

    if (separator > 0)
      params.set(
        entry.slice(0, separator).trim(),
        entry.slice(separator + 1).trim(),
      );
  }

  return { base: match[1]!, params };
}

const familyTokens = (base: string): string[] =>
  base
    .toLowerCase()
    .split(/[-_./\s]+/)
    .filter((token) => token.length > 0 && !versionTokenPattern.test(token));

function paramOverlap(
  requested: ReadonlyMap<string, string>,
  candidate: ReadonlyMap<string, string>,
): number {
  let matches = 0;

  for (const [key, value] of requested)
    if (candidate.get(key) === value) matches += 1;

  return matches;
}

function familyTier(
  requested: readonly string[],
  candidate: readonly string[],
): number {
  if (requested.length === 0 || candidate.length === 0) return 0;

  if (
    requested.length === candidate.length &&
    requested.every((token, index) => token === candidate[index])
  )
    return 3;

  const [shorter, longer] =
    requested.length <= candidate.length
      ? [requested, candidate]
      : [candidate, requested];

  if (shorter.every((token) => longer.includes(token))) return 2;

  if (
    requested.length >= 2 &&
    candidate.length >= 2 &&
    requested[0] === candidate[0]
  )
    return 1;

  return 0;
}

type CandidateScore = {
  value: string;
  baseMatch: boolean;
  familyTier: number;
  overlap: number;
  isDefault: boolean;
  tokenDistance: number;
  index: number;
};

function isBetterCandidate(
  candidate: CandidateScore,
  best: CandidateScore,
): boolean {
  if (candidate.baseMatch !== best.baseMatch) return candidate.baseMatch;

  if (candidate.familyTier !== best.familyTier)
    return candidate.familyTier > best.familyTier;

  if (candidate.overlap !== best.overlap) return candidate.overlap > best.overlap;

  if (candidate.isDefault !== best.isDefault) return candidate.isDefault;

  if (candidate.tokenDistance !== best.tokenDistance)
    return candidate.tokenDistance < best.tokenDistance;

  return candidate.index < best.index;
}

// Picks the closest offered value when a stored choice disappeared: same base/family for models, else the Agent's default.
export function closestOfferedValue(
  option: SessionConfigOption,
  requested: AgentConfigValue['value'],
): AgentConfigValue['value'] {
  if (option.type === 'boolean')
    return typeof requested === 'boolean' ? requested : option.currentValue;

  const choices = configurationChoices(option);

  if (choices.length === 0 || typeof requested !== 'string')
    return option.currentValue;

  const parsedRequest = parseValue(requested);
  const requestedBase = parsedRequest.base.toLowerCase();
  const requestedFamily = isModelOption(option)
    ? familyTokens(parsedRequest.base)
    : [];

  let best: CandidateScore | undefined;

  for (const [index, choice] of choices.entries()) {
    const parsedCandidate = parseValue(choice.value);
    const baseMatch = parsedCandidate.base.toLowerCase() === requestedBase;
    const candidateFamily = isModelOption(option)
      ? familyTokens(parsedCandidate.base)
      : [];
    const tier = baseMatch
      ? 4
      : isModelOption(option)
        ? familyTier(requestedFamily, candidateFamily)
        : 0;

    if (!baseMatch && tier === 0) continue;

    const score: CandidateScore = {
      value: choice.value,
      baseMatch,
      familyTier: tier,
      overlap: paramOverlap(parsedRequest.params, parsedCandidate.params),
      isDefault: choice.value === option.currentValue,
      tokenDistance: Math.abs(candidateFamily.length - requestedFamily.length),
      index,
    };

    if (!best || isBetterCandidate(score, best)) best = score;
  }

  if (best) return best.value;

  return choices.some((choice) => choice.value === option.currentValue)
    ? option.currentValue
    : choices[0]!.value;
}

type FallbackNotice = Extract<FeedUpdate, { sessionUpdate: 'notice' }>;

const formatReplacement = ({
  name,
  previous,
  replacement,
}: ConfigReplacement): string =>
  `${name}: replaced ${String(previous)} with ${String(replacement)}`;

const fallbackTitle = (replacements: readonly ConfigReplacement[]): string =>
  replacements.length === 1 && replacements[0]!.configId === 'model'
    ? 'Model updated'
    : 'Configuration updated';

export function configurationFallbackNotice(
  id: string,
  replacements: readonly ConfigReplacement[],
): FeedEvent {
  const notice: FallbackNotice = {
    id,
    sessionUpdate: 'notice',
    state: 'settled',
    severity: 'info',
    title: fallbackTitle(replacements),
    description: replacements.map(formatReplacement).join('; '),
  };

  return {
    type: 'feed.change',
    turnId: null,
    blobs: [],
    change: { type: 'upsert', update: notice },
  };
}
