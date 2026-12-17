import {
  sessionRequestFile,
  sessionRequestsFolder,
} from '@repo/contracts/session-route';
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

// The request's text as the Shortcut wrote it, or undefined when it is not one.
export function readSessionRequest(text: string): SessionRequest | undefined {
  try {
    return SessionRequest.parse(JSON.parse(text));
  } catch {
    return undefined;
  }
}

// The Shortcut names each request by a UUID; any other id names no folder, so a link cannot point elsewhere.
const requestId = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;

// The request's folder under the App's Caches.
export const sessionRequestFolder = (id: string): string | undefined =>
  requestId.test(id) ? `${sessionRequestsFolder}/${id}` : undefined;

export { sessionRequestFile };
