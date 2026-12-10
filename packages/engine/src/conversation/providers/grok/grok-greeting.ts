// A greeting the voice can answer. Work, yes or okay, stop, and hang up stay with the Agent.
const greeting =
  /^(?:(?:hi|hello|hey|hiya|howdy)(?: there)?|good (?:morning|afternoon|evening)|how are you(?: doing)?|how's it going|who are you|what(?:'s| is) your name)$/u;

const curlyApostrophe = /\u2019/gu;

const spaces = /\s+/gu;

const punctuation = new Set(['.', '!', '?', ',']);

export const answerYourself =
  'Answer this yourself, as Argo, in one short line. It is not work.';

const withoutTrailingPunctuation = (text: string): string => {
  let end = text.length;

  while (end > 0 && punctuation.has(text[end - 1] ?? '')) end -= 1;

  return text.slice(0, end);
};

const wordsOf = (text: string): string =>
  withoutTrailingPunctuation(
    text
      .trim()
      .toLowerCase()
      .replace(curlyApostrophe, "'")
      .replace(spaces, ' '),
  ).trim();

// Whole utterance only. "Hello, fix the bug" is work and must still reach the Agent.
export const staysWithVoice = (text: string): boolean =>
  greeting.test(wordsOf(text));
