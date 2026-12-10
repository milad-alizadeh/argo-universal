import { wordsOf } from './spoken-answer';

// Words around a pick that name no option: "Let's go with the first one, please".
const pickWords = new Set([
  'a',
  'an',
  'the',
  'one',
  'option',
  'choice',
  'pick',
  'choose',
  'go',
  'with',
  'lets',
  'let',
  'us',
  'i',
  'id',
  'want',
  'take',
  'use',
  'please',
  'that',
  'it',
  'ok',
  'okay',
  'yes',
  'yeah',
  'do',
  'just',
  'thanks',
]);

// A negation never picks: "not measure first" is no answer, and a reject is read as a reject.
const negations = new Set(['no', 'not', 'dont', 'never', 'nope', 'nah']);

const ordinals = ['first', 'second', 'third', 'fourth', 'fifth'];

// A title's own words, without the "(Recommended)" an Agent adds to one option.
const titleWords = (title: string): Set<string> =>
  new Set(wordsOf(title.replaceAll(/\(recommended\)/giu, '')));

const named = (said: string[], titles: string[]): number[] =>
  titles.flatMap((title, index) => {
    const words = titleWords(title);

    return said.every((word) => words.has(word)) ? [index] : [];
  });

const counted = (said: string[], titles: string[]): number[] => {
  const [only] = said;
  const index = said.length === 1 && only ? ordinals.indexOf(only) : -1;

  return index >= 0 && index < titles.length ? [index] : [];
};

/*
 * The option the person picked by name, read from their own words (ADR-0064): every word that is not a filler belongs
 * to exactly one option's title, or the words are only an ordinal ("the second one"). Null for anything else, so a
 * request for work that mentions an option is never a pick.
 */
export const readSpokenChoice = (
  said: string,
  titles: string[],
): string | null => {
  const words = wordsOf(said);

  if (words.some((word) => negations.has(word))) return null;

  const content = words.filter((word) => !pickWords.has(word));

  if (content.length === 0) return null;

  const picked = new Set([
    ...named(content, titles),
    ...counted(content, titles),
  ]);

  const [index] = picked;

  return picked.size === 1 && index !== undefined
    ? (titles[index] ?? null)
    : null;
};

// Whether the words name part of an option, such as "Measure first, and fix the docs": then a reply that applies nothing says so.
export const mentionsChoice = (said: string, titles: string[]): boolean => {
  const words = wordsOf(said).filter((word) => !pickWords.has(word));

  return titles.some((title) => {
    const named = titleWords(title);

    return words.some((word) => named.has(word));
  });
};
