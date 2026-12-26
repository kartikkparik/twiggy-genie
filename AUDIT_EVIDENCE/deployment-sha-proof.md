# Deployment SHA proof (production)

- Production URL: https://twiggy-genie-opal-three.vercel.app
- Claimed running commit: 556620a14cdbec53d31bf4243ecb7c703c54cc95 (squash merge of PR #13)
- Lead-confirmed via Vercel API: production alias points to deployment whose git commit is 556620a (deployment dpl_AAUb5AzRD8zegaQX2gDkKieMrekL, state READY).

## What the live site exposes

Command:
  curl -sI https://twiggy-genie-opal-three.vercel.app/

Observed response headers (relevant):
  HTTP/2 200
  strict-transport-security: max-age=63072000; includeSubDomains
  x-content-type-options: nosniff
  x-frame-options: DENY
  server: Vercel
  x-vercel-id: pdx1::...
  etag: "1fcfe9c50b5ff815a3d239dba8699118"

- No `X-Build-Sha`, `X-Vercel-Git-Commit-Sha`, or equivalent header is returned.
- No build-info/version route exists in the app (checked: no /api/version, /api/build, /health route exposing git SHA; /api/test/otp returns 404 in production).
- The HTML document contains a Next.js build id (`"b":"6hnvLSojAy_BiM2GiZGNs"`) which is deployment-specific but is not the git commit SHA and cannot be mapped to 556620a without Vercel API access.

## Conclusion

The running build cannot be proven to be 556620a from the live HTTP response alone. The app exposes no build SHA. The only proof available is the lead's Vercel API confirmation (alias -> deployment with git commit 556620a). This is stated plainly; no overclaim.

## Proposed smallest safe addition (NOT applied now)

Expose the build SHA at build time via a public env var, e.g. in next.config.mjs:

  env: { NEXT_PUBLIC_BUILD_SHA: process.env.VERCEL_GIT_COMMIT_SHA || '' }

and render it in a small `/api/version` route or footer. This is a one-line, non-breaking change to be done in a later PR after approval. Not added in this branch.
