# Round 2 Requirements Matrix

Columns: Requirement | Implementation | Test | Evidence | Status.

## M1 — Authentication and user profiles
| Requirement | Implementation | Test | Evidence | Status |
|---|---|---|---|---|
| Signup with email OTP | `app/api/auth/signup`, `src/core/verifications.ts` | tests/auth.test.ts, browser E2E 2-4 | CI verify/e2e | Verified |
| Login / logout | `app/api/auth/login`, `logout` | tests/auth.test.ts, E2E 5-7 | CI | Verified |
| Password reset | `forgot-password`, `reset-password`, verifications | tests/auth.test.ts | CI | Verified |
| Secure sessions (HttpOnly/SameSite/Secure) | `src/auth/http.ts`, `src/auth/jwt.ts` | tests/auth.test.ts | code review | Verified |
| Profile edit, address, city, diet, allergens, budget | `src/core/users.ts`, `/api/auth/me` | tests/tools.test.ts, E2E 9-11 | CI | Verified |
| Diets: veg, nonveg, Jain, eggetarian | `src/lib/guardrails.ts` DIETS | tests/guardrails.test.ts | CI | Verified |
| User data isolation | queries filter by user_id | tests/tools.test.ts, concurrency | CI | Verified |
| Profile edits keep UI state consistent | `app/api/auth/me/route.ts` (city change clears a cart from another city), `tests/profile-city.test.ts` | tests/profile-city.test.ts, E2E 9-11, 32 | CI verify/e2e | Verified |

## M2 — Commerce API
| Requirement | Implementation | Test | Evidence | Status |
|---|---|---|---|---|
| Restaurant search/filter | `src/core/search.ts` | tests/tools.test.ts | CI | Verified |
| Menu retrieval + dish filter | `getMenu` | tests/tools.test.ts | CI | Verified |
| Cart create/modify/qty/replace | `src/core/cart.ts` | tests/tools.test.ts, E2E 15-17 | CI | Verified |
| Order preview | `previewOrder` | tests/tools.test.ts, E2E 18 | CI | Verified |
| Order placement | `placeOrder` | tests/tools.test.ts, E2E 20 | CI | Verified |
| Order tracking | `trackOrder` | E2E 21 | CI | Verified |
| Order cancellation | `cancelOrder` | tests/tools.test.ts, E2E 22 | CI | Verified |
| Status simulation | `src/core/simulator.ts` | tests/tools.test.ts | CI | Verified |
| ETA prep + travel | `dishEta` in search | tests/tools.test.ts | CI | Verified |
| Closed restaurants never accept orders | guard in cart/orders | tests/tools.test.ts | CI | Verified |
| Accurate money | `src/lib/money.ts` | tests/fuzz.test.ts | CI | Verified |

## M3 — Remote MCP server
| Requirement | Implementation | Test | Evidence | Status |
|---|---|---|---|---|
| Streamable HTTP `/mcp` | `app/mcp/route.ts` | scripts/mcp-smoke.ts | live smoke | Verified |
| Bearer auth per user | `userIdFromApiToken` | tests/auth.test.ts | CI | Verified |
| Typed schemas | `src/core/tools.ts` | tests/tools.test.ts | CI | Verified |
| 9 tools | TOOL_SPECS | tests/tools.test.ts | CI | Verified |
| place_order needs valid unexpired user-authorized confirmation | `placeOrder` transaction | tests/tools.test.ts, concurrency | CI | Verified |

## M4 — Genie agent
| Requirement | Implementation | Test | Evidence | Status |
|---|---|---|---|---|
| NL ordering, multi-turn | `src/agent/index.ts`, `nlu.ts` | tests/agent.test.ts | CI | Verified |
| Cart mods via NL | agent tools | tests/agent.test.ts | CI | Verified |
| Clarification on ambiguity | agent | tests/agent.test.ts | CI | Verified |
| Visible tool calls/results | SSE events | browser E2E | CI | Verified |
| Live cart updates | SSE + view_cart | E2E | CI | Verified |
| Explicit confirmation before place | nlu isAffirmative + backend confirmation | tests/guardrails.test.ts | CI | Verified |
| Error handling | agent catch | tests/agent.test.ts | CI | Verified |
| Missing dish or restaurant: plain reply plus real safe alternatives, then "yes" adds the suggestion and reaches preview | `src/agent/index.ts` pending-suggestion state | tests/agent.test.ts | CI verify | Verified |

## M5 — Guardrails
| Requirement | Implementation | Test | Evidence | Status |
|---|---|---|---|---|
| No allergen violations | `checkDish` | tests/guardrails.test.ts | CI | Verified |
| No diet violations | `checkDish` | tests/guardrails.test.ts | CI | Verified |
| No closed-restaurant orders | cart/orders | tests/tools.test.ts | CI | Verified |
| No ordering without confirmation | placeOrder | tests/tools.test.ts | CI | Verified |
| Additional confirmation above ₹2,000 | over_limit + confirm_over_limit | tests/tools.test.ts | CI | Verified |
| Prompt injection ignored | sanitizeDescription | tests/prompt-injection.test.ts | CI | Verified |
| Profile revalidated at placement | placeOrder transaction | tests/tools.test.ts | CI | Verified |
| Backend authority | all in server | code review | — | Verified |

## M6 — Evaluation
| Requirement | Implementation | Test | Evidence | Status |
|---|---|---|---|---|
| >=25 intents end-to-end | `scripts/eval.ts`, data/intents.json | npm run eval | evals/results | Verified (40/40) |
| Metrics | eval script | latest.json | evals/results | Verified |
| Separate deterministic fallback vs LLM | eval mode field | latest.json | evals/results | Verified |

## Dataset integrity
| Requirement | Implementation | Test | Evidence | Status |
|---|---|---|---|---|
| 120 restaurants, 3000 dishes, 6 cities | `data/*.json`, seed | tests/indexes.test.ts | CI | Verified |
| Preserve IDs | seed | tests/indexes.test.ts | CI | Verified |
| Untrusted descriptions | sanitizeDescription | tests/prompt-injection.test.ts | CI | Verified |
| City filtering, hours, availability, ETA | search | tests/tools.test.ts | CI | Verified |
| JSON/CSV/DB consistency | seed + indexes test | tests/indexes.test.ts | CI | Verified |