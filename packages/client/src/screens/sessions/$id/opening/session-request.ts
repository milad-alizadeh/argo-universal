import { sessionRequestsFolder } from '@repo/contracts/session-route';
import { z } from 'zod';

// A file the Shortcut passed in, kept beside its request under this name.
const RequestedFile = z.object({
  name: z
    .string()
    .min(1)
    .refine((name) => !/[/\\]/.test(name) && name !== '..' && name !== '.'),
  mimeType: z.string().optional(),
});

const blankToUndefined = (text: string | undefined): string | undefined =>
  text?.trim() ? text.trim() : undefined;

// What the Start Session App Shortcut asks New Session to send: written by StartSessionIntent.swift.
const SessionRequest = z.object({
  prompt: z.string().refine((prompt) => prompt.trim().length > 0),
  project: z.string().optional().transform(blankToUndefined),
  files: z.array(RequestedFile).default([]),
});

export type SessionRequest = z.infer<typeof SessionRequest>;

export type RequestedFile = z.infer<typeof RequestedFile>;

const SessionRequestText = z
  .string()
  .transform((text, context) => {
    try {
      return z.json().parse(JSON.parse(text));
    } catch {
      context.addIssue({ code: 'custom', message: 'The request is not JSON' });

      return z.NEVER;
    }
  })
  .pipe(SessionRequest);

// The request's text as the Shortcut wrote it, or undefined, reported, when it is not one.
export function readSessionRequest(text: string): SessionRequest | undefined {
  const read = SessionRequestText.safeParse(text);

  if (read.success) return read.data;
  console.error('Refused a Start Session request', read.error.issues);

  return undefined;
}

// The Shortcut names each request by a UUID; any other id names no folder, so a link cannot point elsewhere.
const requestId =
  /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;

// The request's folder under the App's Caches, for an id the Shortcut made.
export const sessionRequestFolder = (id: string): string | undefined =>
  requestId.test(id) ? `${sessionRequestsFolder}/${id}` : undefined;
