import { z } from 'zod';

type DeliveryFailure = 'unregistered' | 'retry' | 'rejected';

/** Why Expo did not take a push: its error code, or what went wrong reaching it. Never Expo's message. */
export interface Refusal {
  kind: DeliveryFailure;
  reason: string;
}

export function failure(code: string | undefined): Refusal {
  const reason = code ?? 'unnamed error';

  if (code === 'DeviceNotRegistered') return { kind: 'unregistered', reason };

  if (code === 'MessageRateExceeded') return { kind: 'retry', reason };

  return { kind: 'rejected', reason };
}

const RequestErrors = z.object({
  errors: z.array(z.object({ code: z.string() })),
});

// Expo names a refused request in `errors[].code`; the status stands in when it does not.
export async function requestError(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  const code = RequestErrors.safeParse(body).data?.errors[0]?.code;
  const status = `HTTP ${response.status}`;

  return code ? `${status} ${code}` : status;
}

// Expo holds no APNs or FCM key for the App's bundle id, so no push can reach that App.
const credentialsHint =
  " (Expo holds no push key for this App: upload one with `eas credentials` for the App's bundle id)";

export const describeRefusal = ({ reason }: Refusal): string =>
  reason.endsWith('InvalidCredentials') ? reason + credentialsHint : reason;
