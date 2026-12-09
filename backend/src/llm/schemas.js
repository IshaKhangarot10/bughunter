// Zod schemas: the exact JSON shapes we accept from the LLM.
import { z } from 'zod';

export const ACTIONS = ['click', 'type', 'select', 'navigate', 'done'];

export const agentActionSchema = z.object({
  action: z.enum(ACTIONS),
  // element number for click/type/select, URL for navigate, null for done
  target: z.union([z.number().int(), z.string()]).nullable().optional().default(null),
  text: z.string().nullable().optional().default(null), // text to type / option to select
  reason: z.string().nullish().transform((v) => v ?? ''),
  expectation: z.string().nullish().transform((v) => v ?? ''), // what should visibly change after this action
  // only for action = "done":
  verdict: z.enum(['PASS', 'FAIL', 'COULD_NOT_TEST']).nullable().optional().default(null),
  evidence: z.string().nullable().optional().default(null),
}).refine((a) => a.action !== 'done' || a.verdict, { message: 'action "done" requires verdict PASS|FAIL|COULD_NOT_TEST' })
  .refine((a) => !['click', 'type', 'select'].includes(a.action) || a.target !== null, { message: 'click/type/select require a numeric target' });

export const requirementsSchema = z.object({
  requirements: z.array(z.object({
    id: z.string().optional(),
    title: z.string().min(2),
    verify: z.string().min(5),
  })).min(1).max(8),
});
