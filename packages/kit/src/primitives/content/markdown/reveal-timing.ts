/*
 * How long a run of arrived text takes to fade in on iOS and Android: the VoiceGlow's attack, so text arrives as
 * the glow rises. Each run there is a copy of its block (stacked-prose.tsx), so runs stay short and few.
 */
export const fadeMilliseconds = 325;

// How often streamed text is released on iOS and Android: no closer than the copies a fade can hold.
export const paceTickMilliseconds = 100;
