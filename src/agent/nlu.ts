import { Allergen, Diet, normalizeAllergen } from '@/lib/guardrails';

export interface ParsedOrder {
  raw: string;
  maxTotal?: number;
  maxEta?: number;
  minSpice?: number;
  maxSpice?: number;
  quantity?: number;
  cuisine?: string;
  category?: string;
  terms: string[];
  restaurantQuery?: string;
  light?: boolean;
  dietOverride?: Diet;
  knownAllergens: Allergen[];
  explicitVegetarian: boolean;
  hinglish: boolean;
  vague: boolean;
}

const STOPWORDS = new Set(
  `please pls order get me i im i'm want would like love need something anything some a an the that this these those
   under below less than within upto up to max maximum budget of is for from at on in and or with without no not free
   allergic am are vegetarian veg nonveg non food foods lunch dinner breakfast light nice good great tasty best whatever
   they recommend recommends recommendation suggestion suggestions office people person persons one two three four five single
   minutes minute mins min arrives arrive arriving delivery deliver can could you my it be very really today tonight now
   karo kar do dedo de chahiye hai bhai yaar rupees rs inr craving mood eat have give bring send show find suggest options
   bhejo bhej bhejna bhejdo bhejde laao lao la lana mangao manga mangwao kardo chaiye chahie banade banao pleej
   option dish dishes plate plates also too just only something's and/or jain make`
    .split(/\s+/)
    .filter(Boolean),
);

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  single: 1,
};

function singularize(token: string): string {
  if (token.length > 4 && token.endsWith('ies')) return token.slice(0, -3) + 'y';
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

function extractAllergens(text: string): { allergens: Allergen[]; stripped: string } {
  const found = new Set<Allergen>();
  let stripped = text;

  const takeWords = (phrase: string): Allergen[] => {
    const out: Allergen[] = [];
    for (const word of phrase.split(/[\s_]+/)) {
      const a = normalizeAllergen(word);
      if (a) out.push(a);
    }
    return out;
  };

  // "no peanuts", "without dairy", "avoid shellfish", "skip nuts"
  stripped = stripped.replace(
    /\b(?:no|without|free of|free from|avoid|skip)\s+([a-z_][a-z_ ]{2,25}?)(?=\s*(?:[,.;!?]|$|\band\b|\bbut\b|\bunder\b|\bbelow\b|\bthat\b|\bi\b|\bplease\b|\barrives?\b|\bin\b))/g,
    (match, phrase: string) => {
      const hits = takeWords(phrase);
      if (hits.length === 0) return match;
      hits.forEach((h) => found.add(h));
      return ' ';
    },
  );

  // "gluten free", "dairy-free", "peanut free"
  stripped = stripped.replace(/\b([a-z]+)\s*-?\s*free\b/g, (match, word: string) => {
    const a = normalizeAllergen(word);
    if (!a) return match;
    found.add(a);
    return ' ';
  });

  // "allergic to soy", "allergic to peanuts and dairy"
  stripped = stripped.replace(
    /\ballergic\s+to\s+([a-z_][a-z_ ]{2,25}?)(?=\s*(?:[,.;!?]|$|\band\b|\bbut\b|\bunder\b|\bi\b|\bplease\b))/g,
    (match, phrase: string) => {
      const hits = takeWords(phrase);
      if (hits.length === 0) return match;
      hits.forEach((h) => found.add(h));
      return ' ';
    },
  );

  return { allergens: [...found], stripped };
}

/** Rule-based natural-language parser. Works with no LLM key. */
export function parseOrderText(text: string): ParsedOrder {
  const raw = text.trim();
  let work = ` ${raw.toLowerCase()} `;

  const out: ParsedOrder = {
    raw,
    terms: [],
    knownAllergens: [],
    explicitVegetarian: false,
    hinglish: /(karo|kar do|chahiye|dedo|nahi|haan|theek|thik|bhai|yaar|kitna|kya|mein|mujhe)/i.test(raw),
    vague: false,
  };

  const blank = (match: string, keep = ' ') => {
    work = work.replace(match, keep);
  };

  // Restaurant name: "order from Spice House 7, whatever they recommend"
  // "Reorder from <name>: 2 x <dish>" always names a real restaurant, so the
  // name is kept even when it has no restaurant-like keyword (for example "Dosa Plaza").
  const isReorder = /^\s*reorder\b/i.test(raw);
  if (isReorder) {
    work = work.replace(/^\s*reorder\b/i, ' ');
  }
  const fromMatch =
    /\b(?:from|at)\s+([a-z0-9][a-z0-9 .'-]*?)(?=\s+(?:whatever|anything|what|which|that|under|below|in|for|please|only|and|but)\b|[,.;:!?]|$)/i.exec(
      work,
    );
  // "order from Pizza Hut" names a restaurant even when the name has no
  // restaurant-like keyword, so a missing name can be reported as missing.
  const explicitOrderFrom = /^\s*(?:please\s+)?(?:order|get|bring|la|mangao)\s+from\s+/i.test(raw);
  if (
    fromMatch &&
    (isReorder ||
      explicitOrderFrom ||
      /restaurant|spice|house|kitchen|hub|dhaba|corner|cafe|point|express|bistro|bhojanalaya|canteen|grill|wok|junction|darbar|diner|bakery|sweets/i.test(fromMatch[1] + ' '))
  ) {
    out.restaurantQuery = fromMatch[1].trim().toLowerCase();
    blank(fromMatch[0]);
  } else if (fromMatch) {
    // Generic "from X" is usually part of the request ("paneer from a good place"). Drop it.
    blank(fromMatch[0]);
  }

  // Allergens: "no peanuts", "without dairy", "gluten free", "allergic to soy"
  const allergenResult = extractAllergens(work);
  out.knownAllergens = allergenResult.allergens;
  work = allergenResult.stripped;

  // Explicit diet statements
  if (/\b(?:i am|i'm|im)\s+(?:a\s+)?(?:pure\s+)?(?:vegetarian|veg)\b|\bpure veg\b|\bveg only\b|\bvegetarian only\b/.test(work)) {
    out.dietOverride = 'veg';
    out.explicitVegetarian = true;
    work = work.replace(
      /\b(?:i am|i'm|im)\s+(?:a\s+)?(?:pure\s+)?(?:vegetarian|veg)\b|\bpure veg\b|\bveg only\b|\bvegetarian only\b/g,
      ' ',
    );
  }
  if (/\bjain\b/.test(work)) {
    // Jain food is always vegetarian and Jain-friendly.
    out.dietOverride = 'jain';
    work = work.replace(/\bjain\b/g, ' ');
  }
  if (out.dietOverride !== 'jain' && /\bvegetarian\b/.test(work)) {
    out.dietOverride = 'veg';
  }
  if (/\b(?:vegetarian|non-?veg(?:etarian)?)\b/.test(work)) {
    work = work.replace(/\b(?:vegetarian|non-?veg(?:etarian)?)\b/g, ' ');
  }

  // ETA must be parsed before budget so "under 30 minutes" is not read as money.
  const etaMatch = /\b(?:in|within|under|by)\s+(\d{1,3})\s*(?:min|mins|minutes)\b/.exec(work);
  if (etaMatch) {
    const n = Number(etaMatch[1]);
    if (n > 0 && n <= 240) out.maxEta = n;
    blank(etaMatch[0]);
  }
  work = work.replace(/\b(?:arrives?|arriving|delivery)\b/g, ' ');

  // Budget: "under 300", "below ₹350", "budget 400"
  const budgetMatch =
    /\b(?:under|below|less than|within|upto|up to|max(?:imum)?|budget(?:\s*(?:of|is|:))?)\s*(?:rs\.?|inr|₹)?\s*(\d{2,5})\b/.exec(
      work,
    );
  const rupeeMatch = budgetMatch ? null : /\b(?:rs\.?|inr|₹)\s*(\d{2,5})\b/.exec(work);
  const chosenBudget = budgetMatch ?? rupeeMatch;
  if (chosenBudget) {
    const n = Number(chosenBudget[1]);
    if (n >= 20) out.maxTotal = n;
    blank(chosenBudget[0]);
  }

  // Quantity: "10 paneer biryanis", "for two", "2x"
  const qtyMatch = /\b(\d{1,2})\s*(?:x\s+)?(?=[a-z])/.exec(work);
  const forTwoMatch = /\bfor\s+(two|three|four|five|2|3|4|5)\b/.exec(work);
  if (forTwoMatch) {
    const w = forTwoMatch[1];
    out.quantity = NUMBER_WORDS[w] ?? Number(w);
    blank(forTwoMatch[0]);
  } else if (qtyMatch) {
    const n = Number(qtyMatch[1]);
    if (n >= 1 && n <= 50) out.quantity = n;
    blank(qtyMatch[0]);
  }

  // Spice preferences. Check "less spicy" before "spicy".
  const mildMatch = /\b(?:less|not too|not very|kam)\s+(?:spicy|spice|teekha|tikha)\b|\bmild\b|\bnot spicy\b/.exec(work);
  if (mildMatch) {
    out.maxSpice = 2;
    blank(mildMatch[0]);
  } else {
    const spicyMatch = /\b(?:spicy|spice|teekha|tikha|fiery)\b/.exec(work);
    if (spicyMatch) {
      out.minSpice = 4;
      blank(spicyMatch[0]);
    }
  }

  // Light meal
  if (/\blight\b/.test(work)) {
    out.light = true;
    work = work.replace(/\blight\b/g, ' ');
  }

  // Cuisine
  const cuisineMatch = /\b(south indian|north indian|street food|chinese|seafood|healthy)\b/.exec(work);
  if (cuisineMatch) {
    const map: Record<string, string> = {
      'south indian': 'South Indian',
      'north indian': 'North Indian',
      'street food': 'Street Food',
      chinese: 'Chinese',
      seafood: 'Seafood',
      healthy: 'Healthy',
    };
    out.cuisine = map[cuisineMatch[1]];
    blank(cuisineMatch[0]);
  }

  // Category
  const dessertMatch = /\b(desserts?|sweets?|meetha|mithai)\b/.exec(work);
  if (dessertMatch) {
    out.category = 'dessert';
    blank(dessertMatch[0]);
  } else {
    const mealMatch = /\b(lunch|dinner|breakfast)\b/.exec(work);
    if (mealMatch) {
      out.category = mealMatch[1] === 'breakfast' ? 'breakfast' : 'lunch';
      blank(mealMatch[0]);
    }
  }
  if (!out.category && /\bbiryani\b/.test(work)) {
    // "biryani" stays as a dish term; it matches dish names directly.
  }

  // Remaining meaningful terms
  const tokens = work
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  // Drop the quantity number token if it was not consumed.
  const terms: string[] = [];
  for (const token of tokens) {
    if (/^\d+$/.test(token)) continue;
    if (STOPWORDS.has(token)) continue;
    if (token.length <= 1) continue;
    const t = singularize(token);
    if (STOPWORDS.has(t)) continue;
    if (!terms.includes(t)) terms.push(t);
  }
  out.terms = terms.slice(0, 6);

  out.vague =
    out.terms.length === 0 &&
    !out.cuisine &&
    !out.category &&
    !out.restaurantQuery &&
    out.minSpice === undefined &&
    out.maxSpice === undefined &&
    out.maxTotal === undefined &&
    out.maxEta === undefined &&
    out.light !== true &&
    out.knownAllergens.length === 0;

  return out;
}

export function isAffirmative(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/[.!,?]+$/g, '').trim();
  if (!t) return false;
  // Standalone, unambiguous yes only. Any trailing condition/edit makes it ambiguous.
  if (/\b(but|lekin|par|however|wait|change|remove|make|quantity|don'?t|dont|not|unless|except)\b/.test(t)) {
    return false;
  }
  if (isNegative(t)) return false;
  const core = t.replace(/\s+(please|ji|now|thanks)$/g, '').trim();
  const allowed = new Set([
    'yes', 'y', 'yeah', 'yep', 'ya', 'yup', 'sure', 'ok', 'okay',
    'confirm', 'confirmed', 'place it', 'place order', 'order it', 'do it',
    'go ahead', 'proceed', 'haan', 'han', 'ha', 'haan ji', 'theek hai',
    'thik hai', 'thik', 'karo', 'kar do', 'order karo', 'confirm karo',
    'bilkul', 'done', 'please do', 'haan kar do', 'haan karo', 'haan ji karo',
    'yes, place it', 'yes place it', 'place it', 'place order', 'order it',
    'yes, place the order', 'yes place the order',
  ]);
  return allowed.has(core);
}

export function isNegative(text: string): boolean {
  const t = text.trim().toLowerCase();
  return /^(no|nope|nahi|nahin|nai|cancel|stop|wait|mat karo|ruko|don'?t|dont)\b/.test(t);
}

export interface EditCommand {
  kind: 'make_it' | 'swap' | 'remove' | 'clear';
  quantity?: number;
  target?: string;
  want?: string;
}

/** Detect cart edit commands such as "make it two", "swap the paneer for something less spicy". */
export function parseEditCommand(text: string): EditCommand | null {
  const t = text.trim().toLowerCase();

  const makeMatch = /\bmake\s+(?:it|that|this|them)\s+(two|2|three|3|four|4|five|5|double)\b/.exec(t);
  if (makeMatch) {
    const map: Record<string, number> = { two: 2, '2': 2, three: 3, '3': 3, four: 4, '4': 4, five: 5, '5': 5, double: 2 };
    return { kind: 'make_it', quantity: map[makeMatch[1]] };
  }
  if (/^\s*make\s+it\s+\d{1,2}\s*$/.test(t)) {
    return { kind: 'make_it', quantity: Number(t.replace(/\D/g, '')) };
  }

  const swapMatch = /\b(?:swap|replace)\s+(?:the\s+)?(.+?)\s+(?:for|with)\s+(.+)/.exec(t);
  if (swapMatch) {
    return { kind: 'swap', target: swapMatch[1].trim(), want: swapMatch[2].trim() };
  }

  if (/^\s*(clear|empty|reset)\s+(my\s+)?cart\b/.test(t)) return { kind: 'clear' };

  const removeMatch = /^\s*(?:remove|delete|drop)\s+(?:the\s+)?(.+?)(?:\s+from (?:my |the )?cart)?\s*$/.exec(t);
  if (removeMatch) return { kind: 'remove', target: removeMatch[1].trim() };

  return null;
}
