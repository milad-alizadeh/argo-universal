// Fixed words for the person. A credential, a vendor message, or a socket error never goes in one of these.

export const grokSignInReason = 'Sign in to Grok to talk with Grok voice.';

export const grokUnreadableReason = 'Grok voice cannot read the Grok sign-in.';

export const grokUnavailableReason = 'Grok voice is unavailable.';

export const grokConnectReason = 'Grok voice could not connect.';

// An App that sends no rate cannot carry Grok voice's audio: an iPhone build from before it could, or an Android one.
export const grokAppReason =
  'This App cannot carry Grok voice. On an iPhone, update Argo; otherwise talk to Grok from a Mac or a browser.';

export const grokRateReason =
  'Grok voice needs a PCM sample rate of 8000, 16000, 22050, 24000, 32000, 44100, or 48000 Hz.';

export const grokVoicesReason = 'Grok voice could not read its voices.';

export const grokLimitWhy = 'Grok voice ends a Conversation after 120 minutes.';

export const grokLostWhy = 'The connection to Grok voice was lost.';

export const grokErrorWhy = 'Grok voice reported an error.';

export const grokUnreadNote = 'Grok voice sent a message Argo could not read.';

// xAI caps a realtime session at 120 minutes. Tests inject a shorter wait. The words above stay these.
const sessionCapMinutes = 2 * 60;

const msPerSecond = 10 * 10 * 10;

export const grokLimitMs = sessionCapMinutes * 60 * msPerSecond;
