# AUDIT_FINAL_REPORT.md â€” Twiggy Genie final round-2 security hardening

> Historical audit evidence from the round-2 closure work. Current main is `872a917` (PR #14); production runs `556620a`. Numbers below reflect the CI run recorded for that round and have been refreshed to the current main's CI run `51883319207` where applicable.

## A. Executive Summary

**Inspected.** Closure work is on branch `chore/audit-closure-evidence` from actual latest main `556620a`. The earlier hardening round ran on `final/round2-complete-security-hardening` from `3dad700`. Source (auth, users, verifications, cart, orders, confirmations, search, simulator, agent, MCP server, tools), database schema/migrations, all API routes, config, email driver, guardrails, rate limiter, CI workflow, tests, docs. Live deployment probed over real HTTP (read-only).

**Changed this round.**
- Branch `final/round2-complete-security-hardening` created from `3dad700` (squash of prior PR #12).
- Test-only endpoints (`/api/test/otp`, `/api/test/expire-otp`) now fail-closed on Vercel via `config.e2eTestMode` (never active in production even if `E2E_TEST_MODE=true`).
- Rate limiter: added `failClosed` option; sensitive auth/eval endpoints now fail closed when shared storage is unavailable (prevents DB-pressure bypass). Per-account login limit added. Fallback path now logs.
- Timing side channels: padded early-return paths in signup/resend/password-reset to reduce registration-state leakage.
- Request body size limit (1 MB) in `readJson`.
- Security headers: added `Strict-Transport-Security`.
- Config: `e2eTestMode` getter.
- Docs and evidence files.

**Unresolved / blocked.**
- Concurrency tests run in CI against real Postgres only.
- Deployed-SHA comparison needs a Vercel token (lead-owned); the live app exposes no build SHA (see docs/archive/historical/audit-evidence-2026-12-26/deployment-sha-proof.md).
- Independent review pass 1 on head `e61421ebe71426b7d395cc60fac9eb4a5e68201a` (2026-12-26): verdict READY WITH DOCUMENTED LIMITATIONS. Core flows, auth, isolation, order lifecycle, MCP tools and CI passed. Findings N1-N6 recorded below.
- Independent review pass 2 on head `dd3b105` (2026-12-26): all findings verified/fixed (N1, N3, N4, N5 VERIFIED_FIXED; N2 accepted risk; N6 not applied with reason).
- Doc-only fix `81cb77cd91fb84b94c05f522e88c3d397ebcf08d` (CI-verified only, N7 wording).
- PR #13 squash-merged into main `556620a14cdbec53d31bf4243ecb7c703c54cc95` (production deployed, deployment dpl_AAUb5AzRD8zegaQX2gDkKieMrekL, state READY).
- Verified chain (in order): pass 1 `e61421e` -> pass 2 `dd3b105` -> doc-only `81cb77c` -> squash `556620a`.
- Deployment SHA proof: live response exposes no git SHA (no NEXT_PUBLIC build sha / version route / header). Vercel API proof (lead-owned) confirms alias -> deployment with git commit `556620a`. Build id in HTML (`6hnvLSojAy_BiM2GiZGNs`) is deployment-specific but not a git SHA. Smallest safe addition proposed for later: expose `NEXT_PUBLIC_BUILD_SHA` from `VERCEL_GIT_COMMIT_SHA` at build time. Not added now.
- Live HTTP smoke against production passed (see docs/archive/historical/audit-evidence-2026-12-26/live-http-smoke-production.md and mcp-smoke-production.txt): security headers incl. HSTS present, /api/test/otp 404, fresh signup + demo login, cart/preview, place order above â‚¹2,000 with confirmation, track, cancel, per-user isolation. Two test users max.
- MCP smoke against production /mcp passed for all 9 tools (see docs/archive/historical/audit-evidence-2026-12-26/mcp-smoke-production.txt).
- Rate-limit abuse tests added (tests/rate-limit-abuse.test.ts); they run inside the existing real-Postgres CI step with RATE_LIMIT_ENABLED=true (no new CI job). Fail-closed covered by tests/rate-limit-failclosed.test.ts.
- Confirmation expiry (TTL 600s) live verify: COMPLETED. place_order rejected (CONFIRMATION_EXPIRED), no order created. Evidence: docs/archive/historical/audit-evidence-2026-12-26/expiry-wait-production.txt.

**Release recommendation.** READY WITH DOCUMENTED LIMITATIONS. No known Critical/High exploitable production dependency vulnerability (audit clean). Core auth, isolation, order lifecycle, confirmation replay and cancellation verified. Residual gaps documented in section E.

## B. Code Changes (this branch)

- `src/lib/config.ts` â€” `e2eTestMode` getter (Vercel fail-closed).
- `app/api/test/otp/route.ts`, `app/api/test/expire-otp/route.ts` â€” use `config.e2eTestMode`.
- `src/lib/rate-limit.ts` â€” `failClosed` option + logging.
- `app/api/auth/*` â€” failClosed on sensitive limits; per-account login limit.
- `src/core/verifications.ts` â€” timing padding on early returns.
- `src/lib/http.ts` â€” request body size limit.
- `next.config.mjs` â€” HSTS header.
- Docs and evidence files.

## C. Test Evidence

- Typecheck: `npm run typecheck` exit 0.
- Lint: `npm run lint` 0 errors (warnings pre-existioYbë6çm…ªìrëS…ëh¢V¥­æÊ¶§NŠÞiÛazjÞiÛh¢Z.¶›­‰Û
ðQö>`Õñøž•Û-v‹­¡÷ìzÞ¹ç°Í•¹Í¥Ñ¥Ù”Á…Ñ¡Ì™…¥°µ±½Í•½¸ÍÑ½É…”½ÕÑ…”¤ð()5•…ÍÕÉ•Ñ¥µ¥¹œ€¡±½…°°€ÈÀ¥Ñ•É…Ñ¥½¹Ì•… °A±¥Ñ”‘•Øµ…¥°‘É¥Ù•È°¹¼¹•ÑÝ½É¬¤èÍ¥¹ÕÀ•á¥ÍÑ¥¹œµ•µ…¥°Á…Ñ µ•‘¥…¸€ÄÔÈµÌ€ ÄÔÀµÌÍ•ÑQ¥µ•½ÕÐÁ…€¬±½½­ÕÀ¤ìÍ¥¹ÕÀ¹•Üµ•µ…¥°Á…Ñ µ•‘¥…¸€ÐÐµÌ€¡ÍÉåÁÐ€¬Ù•É¥™¥…Ñ¥½¸¥¹Í•ÉÐ€¬‘•Øµ…¥°¤¸=‰Í•ÉÙ•…ÀøÄÀàµÌÉ•µ…¥¹Ì‰•…ÕÍ”Ñ¡”•…É±äµÉ•ÑÕÉ¸Á…Ñ …¹¹½ÐÍ…™•±äÉ•Á±¥…Ñ”Ñ¡”•µ…¥°Í•¹½È…Ù½¥Ñ¡”Á…Ý¥Ñ¡½ÕÐ±•…­¥¹œÉ•¥ÍÑÉ…Ñ¥½¸ÍÑ…Ñ”Ñ¡”½Ñ¡•ÈÝ…ä¸A…ÍÍÝ½ÉÉ•Í•ÐÍ¡½ÝÌ„Í¥µ¥±…ÈÍ¡…Á”€¡•á¥ÍÑ¥¹œ…½Õ¹ÐøÄÔÀµÌÁ…ÙÌÕ¹­¹½Ý¸…½Õ¹ÐøÄÔÀµÌÁ…°Á±ÕÌÍ•¹½¸Ñ¡”­¹½Ý¸Á…Ñ ¤¸Q¡¥Ì¥Ì…•ÁÑ•…Ì„É•Í¥‘Õ…°É¥Í¬¸((ŒŒ¸I•Í¥‘Õ…°É¥Í­Ì…¹‘½Õµ•¹Ñ•±¥µ¥Ñ…Ñ¥½¹Ì((´Q¥µ¥¹œÍ¥‘”¡…¹¹•±ÌÉ•‘Õ•‰ÕÐ¹½Ð•±¥µ¥¹…Ñ•€¡•µ…¥°µÍ•¹Á…Ñ ¹½Ð½¹ÍÑ…¹ÐµÑ¥µ”¤¸(´I…Ñ”µ±¥µ¥Ð™…±±‰…¬¥ÌÁ•ÈµÁÉ½•ÍÌÝ¡•¸Í¡…É•ÍÑ½É…”¥ÌÕ¹…Ù…¥±…‰±”ìÍ•¹Í¥Ñ¥Ù”•¹‘Á½¥¹ÑÌ¹½Ü™…¥°±½Í•¸(´Í•ÍÍ¥½¹UÍ•É%‘€É½Õ¹ÑÉ¥ÀÁ•ÈÉ•ÅÕ•ÍÐìÑÉ…¹Í¥•¹Ð•ÉÉ½È…¸±½œ„ÕÍ•È½ÕÐ¸(´Q•ÍÐµ½¹±ä•¹‘Á½¥¹ÑÌÍ¡¥À¥¸ÁÉ½‘ÕÑ¥½¸‰Õ¥±‰ÕÐ…É”Õ¹É•…¡…‰±”½¸Y•É•°€¡™…¥°µ±½Í•Õ…É¤¸(´½¹ÕÉÉ•¹äÑ•ÍÑÌÉÕ¸¥¸$……¥¹ÍÐÉ•…°A½ÍÑÉ•Ì½¹±ä¸(´M¡½ÉÐµQQ0½¹™¥Éµ…Ñ¥½¸•áÁ¥ÉäèYI%%½¸ÁÉ½‘ÕÑ¥½¸¸QQ0€ØÀÁÌ€¡•áÁ¥É•Í}¥¹}Í•½¹‘Ì€ØÀÀ°•áÁ¥É•Í}…Ð€ÈÀÈØ´ÄÈ´ÈÙPÀÈèÀØèÄÔ¸ÈäÑh¤¸½¹™¥Éµ…Ñ¥½¸¥™}mIQt¸]…¥Ñ•€ØÄÁÌìÁ±…•}½É‘•ÈÉ•ÑÕÉ¹•=9%I5Q%=9}aA%Iì½É‘•ÉÌ±¥ÍÐ•µÁÑä‰•™½É”…¹…™Ñ•È¸Ù¥‘•¹”è‘½Ì½…É¡¥Ù”½¡¥ÍÑ½É¥…°½…Õ‘¥Ðµ•Ù¥‘•¹”´ÈÀÈØ´ÄÈ´ÈØ½•áÁ¥ÉäµÝ…¥ÐµÁÉ½‘ÕÑ¥½¸¹ÑáÐ¸(´•Á±½å•µM!½µÁ…É¥Í½¸èY•É•°A$ÁÉ½½˜±•…µ½Ý¹•ì±¥Ù”…ÁÀ•áÁ½Í•Ì¹¼‰Õ¥±M!€¡Í•”‘½Ì½…É¡¥Ù”½¡¥ÍÑ½É¥…°½…Õ‘¥Ðµ•Ù¥‘•¹”´ÈÀÈØ´ÄÈ´ÈØ½‘•Á±½åµ•¹ÐµÍ¡„µÁÉ½½˜¹µ¤¸((ŒŒ¸I•±•…Í”•¥Í¥½¸()Id]%Q =U59Q1%5%QQ%=9L¸%¹‘•Á•¹‘•¹ÐI½Õ¹€ÄÀÙ•É¥™¥…Ñ¥½¸½µÁ±•Ñ•½¸”ØÄÐÈÅ•€€ ÈÀÈØ´ÄÈ´ÈØ¤ìÍ•”I½Õ¹€ÄÀÍ•Ñ¥½¸¸((ŒŒ¸I•Á½Í¥Ñ½ÉäMÑ…Ñ”((´MÑ…ÉÑ¥¹œ½µµ¥Ðè€Í‘…ÜÀÀÉ…™™”á‘ŒÀØÄäÐÑá‘‰…ŒàÌÝ”ÙŒàÅÈÜÔÙ€¸(´]½É­¥¹œ‰É…¹ è™¥¹…°½É½Õ¹Èµ½µÁ±•Ñ”µÍ•ÕÉ¥Ñäµ¡…É‘•¹¥¹€¸(´¥¹…°½µµ¥ÐèÍ•”¥Ð±½œ…™Ñ•ÈÁÕÍ ¸(´Q•ÍÑÌèÑåÁ•¡•¬€À°±¥¹Ð€À•ÉÉ½ÉÌ°A±¥Ñ”€ÄÈàÁ…ÍÍ•¼ÄÌÍ­¥ÁÁ•°É•…°A½ÍÑÉ•Ì€ÄÐÄÁ…ÍÍ•°‰Õ¥±€À°…Õ‘¥Ð€ÀÙÕ±¹Ì°‰É½ÝÍ•ÈÉ€Èà¸(´•Á±½åµ•¹ÐÍÑ…ÑÕÌèÁÉ½‘ÕÑ¥½¸¥Ì±¥Ù”…ÐÑÝ¥äµ•¹¥”µ½Á…°µÑ¡É•”¹Ù•É•°¹…ÁÁ€°‘•Á±½å•™É½´½µµ¥Ð€ÔÔØØÈÁ„€¡AH€ŒÄÌ°‘•Á±½åµ•¹Ð‘Á±}UˆÕéIáé•…E`É­-¥•5É•­0°ÍÑ…Ñ”Id¤¸1…Ñ•ÍÐµ…¥¸€ àÜÉ„äÄÜ¤¥Ì…¡•…½˜Ñ¡”‘•Á±½å•M!‰ä‘½Ì½Ñ•ÍÑÌ½¹±äìÑ¡”±¥Ù”…ÁÀÌ‰Õ¥±M!¥Ì¹½Ð•áÁ½Í•€¡Í•”‘½Ì½…É¡¥Ù”½¡¥ÍÑ½É¥…°½…Õ‘¥Ðµ•Ù¥‘•¹”´ÈÀÈØ´ÄÈ´ÈØ½‘•Á±½åµ•¹ÐµÍ¡„µÁÉ½½˜¹µ¤¸