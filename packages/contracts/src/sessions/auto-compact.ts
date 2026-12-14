import { z } from 'zod';

// The fewest tokens Auto-compact accepts: below this a Session would compact away the instructions it starts with.
export const minimumAutoCompactTokens = 20_000;

/*
 * When Sessions compact on their own, as a count of context tokens (ADR-0081). Null leaves each Agent to its own
 * default. It is a count, not a share of the window, so it means the same on every model.
 */
export const AutoCompactSetting = z.strictObject({
  tokens: z.int().min(minimumAutoCompactTokens).nullable(),
});

export type AutoCompactSetting = z.infer<typeof AutoCompactSetting>;

// Whether a Session's context reached the Auto-compact count, read from its last reported usage.
export const reachedAutoCompact = (
  setting: AutoCompactSetting,
  used: number | undefined,
): boolean =>
  setting.tokens !== null && used !== undefined && used >= setting.tokens;
