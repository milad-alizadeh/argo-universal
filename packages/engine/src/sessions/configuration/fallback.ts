import {
  configurationChoices,
  isModelOption,
  type FeedUpdate,
  type SessionConfigOption,
  type SessionConfigSelectOption,
} from '@repo/contracts';
import type { FeedEvent } from '../../feed';
import type { AgentConfigValue } from './values';

export type ConfigReplacement = {
  configId: string;
  name: string;
  isModel: boolean;
  previous: AgentConfigValue['value'];
  replacement: AgentConfigValue['value'];
};

const matchTier = {
  none: 0,
  sharedVendor: 1,
  subsetFamily: 2,
  exactFamily: 3,
  baseMatch: 4,
} as const;

type ParsedValue = {
  base: string;
  params: Map<string, string>;
};

const parameterizedPattern = /^([^[]+)\[([^\]]*)\]$/;

const versionPrefixes = new Set(['latest', 'preview', 'beta', 'alpha']);

const isVersionToken = (token: string): boolean =>
  versionPrefixes.has(token) ||
  /^v?\d+(?:\.\d+)*$/.test(token) ||
  /^\d+[km]$/.test(token) ||
  /^rc\d*$/.test(token);

function parseValue(value: string): ParsedValue {
  const match = parameterizedPattern.exec(value);

  if (!match?.[1] || match[2] === undefined)
    return { base: value, params: new Map() };

  const params = new Map<string, string>();

  for (const entry of match[2].split(',')) {
    const separator = entry.indexOf('=');

    if (separator > 0)
      params.set(
        entry.slice(0, separator).trim(),
        entry.slice(separator + 1).trim(),
      );
  }

  return { base: match[1], params };
}

const familyTokens = (base: string): string[] =>
  base
    .toLowerCase()
    .split(/[-_./\s]+/)
    .filter((token) => token.length > 0 && !isVersionToken(token));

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
  if (requested.length === 0 || candidate.length === 0) return matchTier.none;

  if (
    requested.length === candidate.length &&
    requested.every((token, index) => token === candidate[index])
  )
    return matchTier.exactFamily;

  const [shorter, longer] =
    requested.length <= candidate.length
      ? [requested, candidate]
      : [candidate, requested];

  if (shorter.every((token) => longer.includes(token)))
    return matchTier.subsetFamily;

  if (
    requested.length >= 2 &&
    candidate.length >= 2 &&
    requested[0] === candidate[0]
  )
    return matchTier.sharedVendor;

  return matchTier.none;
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

type RequestMatch = {
  parsed: ParsedValue;
  base: string;
  family: string[];
  modelOption: boolean;
  currentValue: string;
};

function isBetterCandidate(
  candidate: CandidateScore,
  best: CandidateScore,
): boolean {
  if (candidate.baseMatch !== best.baseMatch) return candidate.baseMatch;

  if (candidate.familyTier !== best.familyTier)
    return candidate.familyTier > best.familyTier;

  if (candidate.overlap !== best.overlap)
    return candidate.overlap > best.overlap;

  if (candidate.isDefault !== best.isDefault) return candidate.isDefault;

  if (candidate.tokenDistance !== best.tokenDistance)
    return candidate.tokenDistance < best.tokenDistance;

  return candidate.index < best.index;
}

const candidateTier = (
  request: RequestMatch,
  baseMatch: boolean,
  candidateFamily: readonly string[],
): number => {
  if (baseMatch) return matchTier.baseMatch;

  return request.modelOption
    ? familyTier(request.family, candidateFamily)
    : matchTier.none;
};

function scoreCandidate(
  request: RequestMatch,
  choice: SessionConfigSelectOption,
  index: number,
): CandidateScore | undefined {
  const parsed = parseValue(choice.value);
  const baseMatch = parsed.base.toLowerCase() === request.base;
  const candidateFamily = request.modelOption ? familyTokens(parsed.base) : [];
  const tier = candidateTier(request, baseMatch, candidateFamily);

  if (!baseMatch && tier === matchTier.none) return undefined;

  return {
    value: choice.value,
    baseMatch,
    familyTier: tier,
    overlap: paramOverlap(request.parsed.params, parsed.params),
    isDefault: choice.value === request.currentValue,
    tokenDistance: Math.abs(candidateFamily.length - request.family.length),
    index,
  };
}

function bestOfferedChoice(
  request: RequestMatch,
  choices: readonly SessionConfigSelectOption[],
): string | undefined {
  let best: CandidateScore | undefined;

  for (const [index, choice] of choices.entries()) {
    const score = scoreCandidate(request, choice, index);

    if (score && (!best || isBetterCandidate(score, best))) best = score;
  }

  return best?.value;
}

const defaultOfferedValue = (
  currentValue: string,
  choices: readonly SessionConfigSelectOption[],
): string =>
  choices.some((choice) => choice.value === currentValue)
    ? currentValue
    : (choices[0]?.value ?? currentValue);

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

  const parsed = parseValue(requested);
  const modelOption = isModelOption(option);

  const request: RequestMatch = {
    parsed,
    base: parsed.base.toLowerCase(),
    family: modelOption ? familyTokens(parsed.base) : [],
    modelOption,
    currentValue: option.currentValue,
  };

  return (
    bestOfferedChoice(request, choices) ??
    defaultOfferedValue(option.currentValue, choices)
  );
}

const coerceParamValue = (
  option: SessionConfigOption,
  raw: string,
): AgentConfigValue['value'] => {
  if (option.type !== 'boolean') return raw;

  if (raw === 'true') return true;

  if (raw === 'false') return false;

  return raw;
};

// Extracts `[k=v,...]` parameters from a bracketed value into matching separate options not already stored.
export function migratedBracketChoices(
  options: readonly SessionConfigOption[],
  requested: AgentConfigValue['value'],
  existingConfigIds: ReadonlySet<string>,
): AgentConfigValue[] {
  if (typeof requested !== 'string') return [];

  const { params } = parseValue(requested);

  if (params.size === 0) return [];

  const migrated: AgentConfigValue[] = [];

  for (const [configId, rawValue] of params) {
    if (existingConfigIds.has(configId)) continue;

    const option = options.find((candidate) => candidate.configId === configId);

    if (option)
      migrated.push({ configId, value: coerceParamValue(option, rawValue) });
  }

  return migrated;
}

type FallbackNotice = Extract<FeedUpdate, { sessionUpdate: 'notice' }>;

const formatReplacement = ({
  name,
  previous,
  replacement,
}: ConfigReplacement): string =>
  `${name}: replaced ${String(previous)} with ${String(replacement)}`;

const fallbackTitle = (replacements: readonly ConfigReplacement[]): string =>
  replacements.length === 1 && replacements[0]?.isModel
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
