import { config } from '@/lib/config';
import type { ParsedOrder } from './nlu';

// Optional LLM enhancement. The LLM only helps understand free-form text
// (fills gaps the rule parser missed). It never decides guardrails, cart
// changes, confirmation or orders: those stay in deterministic code.

export interface LlmResult {
  used: boolean;
  tokens: number;
  patch?: {
    terms?: string[];
    cuisine?: string;
    category?: string;
  };
}

const ALLOWED_CUISINES = ['South Indian', 'Chinese', 'Biryani', 'Street Food', 'Healthy', 'Desserts', 'North Indian', 'Seafood'];
const ALLOWED_CATEGORIES = ['dessert', 'biryani', 'chinese', 'seafood', 'south indian', 'north indian', 'street food', 'healthy', 'lunch', 'dinner'];

async function chatJson(system: string, user: string): Promise<{ content: string; tokens: number }> {
  const { apiKey, baseUrl, model } = config.llm;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`LLM request failed with ${res.status}`);
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { total_tokens?: number };
    };
    return {
      content: data.choices?.[0]?.message?.content ?? '{}',
      tokens: Number(data.usage?.total_tokens ?? 0),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Ask the LLM to fill gaps in the rule-based parse. Safe to call: falls back on any error. */
export async function enhanceWithLlm(message: string, baseline: ParsedOrder): Promise<LlmResult> {
  if (!config.llm.apiKey) return { used: false, tokens: 0 };
  const system =
    'You extract food ordering search filters from a user message for an Indian food delivery app. ' +
    'Return ONLY JSON with keys: terms (array of lowercase dish keywords such as "paneer", "biryani", "dosa", "gulab jamun"), ' +
    'cuisine (one of ' + JSON.stringify(ALLOWED_CUISINES) + ' or null), ' +
    'category (one of ' + JSON.stringify(ALLOWED_CATEGORIES) + ' or null). ' +
    'Do not invent filters that are not in the message. Do not return quantities, prices or constraints.';
  try {
    const { content, tokens } = await chatJson(system, message);
    const parsed = JSON.parse(content) as { terms?: unknown; cuisine?: unknown; category?: unknown };
    const patch: LlmResult['patch'] = {};
    if (baseline.terms.length === 0 && Array.isArray(parsed.terms)) {
      const terms = parsed.terms
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.toLowerCase().trim())
        .filter((t) => t.length > 1 && t.length < 30)
        .slice(0, 4);
      if (terms.length > 0) patch.terms = terms;
    }
    if (!baseline.cuisine && typeof parsed.cuisine === 'string' && ALLOWED_CUISINES.includes(parsed.cuisine)) {
      patch.cuisine = parsed.cuisine;
    }
    if (!baseline.category && typeof parsed.category === 'string' && ALLOWED_CATEGORIES.includes(parsed.category)) {
      patch.category = parsed.category;
    }
    return { used: true, tokens, patch };
  } catch {
    // Any LLM failure: deterministic parser result is still used.
    return { used: false, tokens: 0 };
  }
}
