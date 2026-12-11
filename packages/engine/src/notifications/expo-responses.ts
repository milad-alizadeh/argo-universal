import { z } from 'zod';

// The shapes Expo answers a send and a receipt request with.
const Failed = z.object({
  status: z.literal('error'),
  details: z.object({ error: z.string().optional() }).optional(),
});

const Ticket = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), id: z.string() }),
  Failed,
]);

const Receipt = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok') }),
  Failed,
]);

export const TicketResponse = z.object({ data: Ticket });

export const ReceiptResponse = z.object({
  data: z.record(z.string(), Receipt),
});
