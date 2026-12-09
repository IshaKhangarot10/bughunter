// Step 1 of a scan: original prompt -> 4-6 testable requirements (1 LLM call, Zod-validated).
import { callJson } from '../llm/index.js';
import { requirementsSchema } from '../llm/schemas.js';
import { EXTRACT_SYSTEM } from '../llm/prompts.js';
import { config } from '../config.js';

export async function extractRequirements(prompt, max = config.limits.maxRequirements) {
  const meta = {};
  const { requirements } = await callJson({
    system: EXTRACT_SYSTEM,
    user: `ORIGINAL PROMPT:\n"""${prompt.slice(0, 3000)}"""`,
    schema: requirementsSchema,
    meta,
  });
  return {
    model: meta.provider,
    requirements: requirements.slice(0, max).map((r, i) => ({ id: `R${i + 1}`, title: r.title, verify: r.verify })),
  };
}
