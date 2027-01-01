import { z } from 'zod';

const Refusal = z.object({ error: z.string() });

/*
 * The owner's browser, as a test plays it: it opens the consent URL, and follows the redirect back to Argo's loopback
 * callback over plain HTTP, which is the listener the Server bound on the Server Device.
 */
export const consentInBrowser =
  (fetch: typeof globalThis.fetch): ((url: string) => Promise<void>) =>
  async (url) => {
    const consent = await fetch(url, { redirect: 'manual' });
    const back = consent.headers.get('location');

    if (back === null) throw new Error(await refusedPage(url, consent));
    await globalThis.fetch(back);
  };

/*
 * What a browser that was shown a refusal instead of a consent page reports back: the status and the error code the
 * authorization server actually gave, so the person reads what went wrong rather than that they did not finish.
 */
async function refusedPage(url: string, consent: Response): Promise<string> {
  const refusal = Refusal.safeParse(await consent.json().catch(() => null));
  const code = refusal.success ? ` (${refusal.data.error})` : '';

  return `${new URL(url).host} answered ${consent.status}${code} at its sign-in page`;
}
