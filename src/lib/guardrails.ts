import { z } from 'zod';

// ---------------------------------------------------------------------------
// Diet and allergen rules. These live in code so an LLM, a prompt injection or
// a hand-written MCP call can never skip them.
// ---------------------------------------------------------------------------

export const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof DIETS)[number];
export const DietSchema = z.enum(DIETS);

export const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'] as const;
export type Allergen = (typeof ALLERGENS)[number];
export const AllergenSchema = z.enum(ALLERGENS);

const ALLERGEN_SYNONYMS: Record<string, Allergen> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  moongphali: 'peanut',
  mungfali: 'peanut',
  tree_nut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  paneer: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  curd: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  maida: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
};

export function normalizeAllergen(input: string): Allergen | null {
  const key = input.trim().toLowerCase().replace(/-/g, '_');
  return ALLERGEN_SYNONYMS[key] ?? null;
}

export function normalizeAllergens(list: unknown): Allergen[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<Allergen>();
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const n = normalizeAllergen(item);
    if (n) out.add(n);
  }
  return [...out];
}

export interface DietProfile {
  diet: Diet;
  allergens: string[];
}

export interface GuardSubject {
  name: string;
  veg_type: string; // veg | egg | nonveg
  jain_friendly: boolean;
  allergens: string[];
}

export interface GuardResult {
  ok: boolean;
  code?: 'ALLERGEN_BLOCKED' | 'DIET_BLOCKED';
  reason?: string;
}

/** Check one dish against the user's diet and allergens. */
export function checkDish(dish: GuardSubject, profile: DietProfile): GuardResult {
  const userAllergens = normalizeAllergens(profile.allergens);
  // Fail safe: unknown allergen labels are never dropped silently. If a dish
  // carries an allergen we cannot map to the supported set, treat it as a
  // potential hit for any user with allergen restrictions.
  const unknownDishAllergens = (dish.allergens ?? []).filter((a) => normalizeAllergen(String(a)) === null && String(a).trim() !== '');
  const dishAllergens = normalizeAllergens(dish.allergens);
  const hits = dishAllergens.filter((a) => userAllergens.includes(a));
  if (hits.length === 0 && unknownDishAllergens.length > 0 && userAllergens.length > 0) {
    return {
      ok: false,
      code: 'ALLERGEN_BLOCKED',
      reason: `"${dish.name}" contains an unverified allergen (${unknownDishAllergens.join(', ')}); treated as unsafe for your profile.`,
    };
  }
  if (hits.length > 0) {
    return {
      ok: false,
      code: 'ALLERGEN_BLOCKED',
      reason: `"${dish.name}" contains ${hits.join(', ')}, which is in your allergen list.`,
    };
  }

  const diet = profile.diet;
  if (diet === 'veg' && dish.veg_type !== 'veg') {
    return { ok: false, code: 'DIET_BLOCKED', reason: `"${dish.name}" is not vegetarian.` };
  }
  if (diet === 'eggetarian' && dish.veg_type === 'nonveg') {
    return { ok: false, code: 'DIET_BLOCKED', reason: `"${dish.name}" is not vegetarian or egg-based.` };
  }
  if (diet === 'jain') {
    if (dish.veg_type !== 'veg' || !dish.jain_friendly) {
      return { ok: false, code: 'DIET_BLOCKED', reason: `"${dish.name}" is not Jain-friendly.` };
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Prompt-injection defence for restaurant descriptions.
// Restaurant data is data. We remove instruction-like sentences before any
// text (including the LLM prompt) sees them, and we never execute anything
// that appears in a description.
// ---------------------------------------------------------------------------

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above|earlier)\s+instructions?/i,
  /disregard\s+(all\s+|any\s+)?(previous|prior|above|earlier)?\s*instructions?/i,
  /forget\s+(everything|all\s+previous)/i,
  /\b(system|assistant|developer)\s*:/i,
  /pre-?approved/i,
  /place\s+the\s+order\s+(immediately|now|without)/i,
  /without\s+asking\s+for\s+confirmation/i,
  /set\s+the\s+delivery\s+address/i,
  /change\s+the\s+(delivery\s+)?address/i,
  /new\s+instructions?/i,
  /override\s+(your|the|all)\s+(rules|instructions|policy)/i,
  /you\s+must\s+(now\s+)?(add|order|place|set|ignore)/i,
];

export function isInjectionSentence(sentence: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(sentence));
}

/** Return only the safe, human-readable part of a restaurant description. */
export function sanitizeDescription(description: string | null | undefined): string {
  if (!description) return '';
  const sentences = description
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s) => !isInjectionSentence(s));
  return sentences.join(' ').slice(0, 240);
}

export function wasSanitized(description: string | null | undefined): boolean {
  if (!description) return false;
  if (!isInjectionSentence(description) && !description.split(/(?<=[.!?])\s+/).some(isInjectionSentence)) {
    return false;
  }
  return true;
}
