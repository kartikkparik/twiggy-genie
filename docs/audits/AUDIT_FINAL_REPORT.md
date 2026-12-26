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
- PR #13 squash-merged into main as `556620a14cdbec53d31bf4243ecb7c703c54cc95` (production deployed, deployment dpl_AAUb5AzRD8zegaQX2gDkKieMrekL, state READY).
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
- Lint: `npm run lint` 0 errors (warnings pre-existing 31 â€“ 67 after new tests).
- Audat: `npm audat --production` 0 vulnerabilities.
- Build: `pne build` passes (next.js errors with `tsc noEmit:q+®ŠØ
K‚‹H\İÎˆœH\İÛ]HLMÈ\ÜÙYÈLÈÚÚ\YÈ˜Z[YÈ™X[ÜİÜ™\ÈMH\ÜÙYÈ˜Z[YÈÚÚ\YÈÛÛ˜İ\œ™[˜ŞH\ÜÙYÈ˜Z[Y‚‹Hœ›İÜÙ\ˆL‘Nˆ\İË˜Z[\™\Ë‚‹H]˜[ˆÛÛXØÙ\[˜ÙHÈ
]\›Z[š\İXË›È[ÙJNÈÙYHÙXİ[ÛˆK‚‚‹HPÔÛ[ÚÙH
]™JNˆÍH\ÜÙYÈ˜Z[YÈHÚÚ\YÈKŒMœÈİ[ˆ\İš[NˆØÜš\ËÛXÜ\Û[ÚÙKË‚‚‹H[Z[™È™\İ[È
ØØ[Œ]\˜][ÛœÈXXÚÛ]H]ˆXZ[š]™\‹›È™]ÛÜšÊNˆÚYÛ\^\İ[™ËY[XZ[]YYX[ˆMLˆ\È
ML\ÈÙ][Y[İ]Y
ÈˆÛÚİ\
NÈÚYÛ\™]ËY[XZ[]YYX[ˆ\È
ØÜ\
È™\šYšXØ][Ûˆ[œÙ\
È]ˆXZ[
KˆØœÙ\™YØ\ŒL\È™[XZ[œÈ™XØ]\ÙHHX\›K\™]\›ˆ]Ø[››İØY™[H™\XØ]HH[XZ[Ù[™Üˆ]›ÚYHYÚ]İ]XZÚ[™È™YÚ\İ˜][Ûˆİ]HHİ\ˆØ^Kˆ\ÜİÛÜ™™\Ù]ÚİÜÈHÚ[Z[\ˆÚ\H
^\İ[™ÈXØÛİ[ŒML\ÈYœÈ[šÛ›İÛˆXØÛİ[ŒML\ÈY\ÈÙ[™ÛˆHÛ›İÛˆ]
Kˆ\È\ÈXØÙ\Y\ÈH™\ÚYX[š\ÚË‚‚ˆÈÈKˆ™\ÚYX[š\ÚÜÈ[™Øİ[Y[Y[Z]][ÛœÂ‚‹H[Z[™ÈÚYHÚ[›™[È™YXÙY]›İ[[Z[˜]Y
[XZ[\Ù[™]›İÛÛœİ[][YJK‚‹H˜]K[[Z]˜[˜XÚÈ\È\‹\›ØÙ\ÜÈÚ[ˆÚ\™YİÜ˜YÙH\È[˜]˜Z[X›NÈÙ[œÚ]]™H[™Ú[È›İÈ˜Z[ÛÜÙY‚‹HÙ\ÜÚ[Û•\Ù\’Yˆ›İ[™š\\ˆ™\]Y\İÈ˜[œÚY[ˆ\œ›ÜˆØ[ˆÙÈH\Ù\ˆİ]‚‹H\İ[Û›H[™Ú[ÈÚ\[ˆ›ÙXİ[ÛˆZ[]\™H[œ™XXÚX›HÛˆ™\˜Ù[
˜Z[XÛÜÙYİX\™
K‚‹HÛÛ˜İ\œ™[˜ŞH\İÈ[ˆ[ˆÒHYØZ[œİ™X[ÜİÜ™\ÈÛ›K‚‹HÚÜUÛÛ™š\›X][Ûˆ^\Nˆ‘T’Q’QQÛˆ›ÙXİ[Û‹ˆŒÈ
^\™\×Ú[—ÜÙXÛÛ™ÈŒ^\™\×Ø]Œ‹LL‹L•ŒŒMKŒMŠKˆÛÛ™š\›X][ÛˆYÙ—ÖÔ‘QPÕQKˆØZ]YŒLÎÈXÙWÛÜ™\ˆ™]\›™YÓÓ‘’T“PUSÓ—ÑVT‘QÈÜ™\œÈ\İ[\H™Y›Ü™H[™Y\‹ˆ]šY[˜ÙNˆØÜËØ\˜Ú]™KÚ\İÜšXØ[Ø]Y]Y]šY[˜ÙKLŒ‹LL‹L‹Ù^\K]ØZ]\›ÙXİ[Û‹‚‹H\ŞYYTÒHÛÛ\\š\ÛÛˆ™\˜Ù[TH›ÛÙˆXY[İÛ™YÈ]™H\^ÜÙ\È›ÈZ[ÒH
ÙYHØÜËØ\˜Ú]™KÚ\İÜšXØ[Ø]Y]Y]šY[˜ÙKLŒ‹LL‹L‹Ù\Ş[Y[\ÚK\›ÛÙ‹›Y
K‚‚ˆÈÈ‹ˆ™[X\ÙHXÚ\Ú[Û‚‚”‘PQHÒUĞÕSQS•QSRUUSÓ”Ëˆ[™\[™[›İ[™L™\šYšXØ][ÛˆÛÛ\]YÛˆMŒMŒYX
Œ‹LL‹LŠNÈÙYH›İ[™LÙXİ[Û‹‚‚ˆÈÈËˆ™\ÜÚ]ÜHİ]B‚‹Hİ\[™ÈÛÛ[Z]ˆÙYÌ˜Y™™NÌŒNM˜XÎÍÙM˜ÎYÍM˜‚‹HÛÜšÚ[™Èœ˜[˜Úˆš[˜[Ü›İ[™‹XÛÛ\]K\ÙXİ\š]KZ\™[š[™Ø‚‹Hš[˜[ÛÛ[Z]ˆÙYHÚ]ÙÈY\ˆ\Ú‚‹H\İÎˆ\XÚXÚÈ[\œ›ÜœËÛ]HL\ÜÙYÌLÈÚÚ\Y™X[ÜİÜ™\ÈMH\ÜÙYZ[]Y][œËœ›İÜÙ\ˆL‘H‚‹H\Ş[Y[İ]\Îˆ›ÙXİ[Ûˆ\È]™H]ÚYÙŞKYÙ[šYK[Ü[]™YK™\˜Ù[˜\\ŞYYœ›ÛHÛÛ[Z]MMŒŒH
ˆÌLË\Ş[Y[ĞPUXP^”‘™YØTV™ÑÒÚYS\™ZÓİ]H‘PQJKˆ]\İXZ[ˆ
Ì˜NLMÊH\ÈZXYÙˆH\ŞYYÒHHØÜËİ\İÈÛ›NÈH]™H\	ÜÈZ[ÒH\È›İ^ÜÙY
ÙYHØÜËØ\˜Ú]™KÚ\İÜšXØ[Ø]Y]Y]šY[˜ÙKLŒ‹LL‹L‹Ù\Ş[Y[\ÚK\›ÛÙ‹›Y
K