import { grokSignInReason } from './grok-reasons';

// A credential for one Conversation. The token stays in the caller's local variable.
export type GrokCredential =
  | { present: true; token: string }
  | { present: false; reason: string };

// Reads the Grok Build sign-in. Called only when no API key is set.
export type GrokSignIn = () => GrokCredential | Promise<GrokCredential>;

// An xAI API key when the Server has one. Otherwise the sign-in, unchanged.
export async function credentialOf(
  environment: NodeJS.ProcessEnv,
  readSignIn: GrokSignIn,
): Promise<GrokCredential> {
  const key = environment.XAI_API_KEY?.trim() ?? '';

  if (key.length > 0) return { present: true, token: key };

  return await readSignIn();
}

export const missingSignIn = (): GrokCredential => ({
  present: false,
  reason: grokSignInReason,
});
