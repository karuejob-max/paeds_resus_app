# Render build budget

Every merge to `main` builds and deploys `paeds-resus-sg` (www.paedsresus.com) on Render. Builds use **pipeline minutes**:

- 500 minutes a month are included (Hobby workspace, Starter build tier).
- After that Render buys more in blocks of 1,000 minutes for $5.
- The workspace spend limit is **$10 a month**, so the hard ceiling is about **2,500 build minutes a month**. When it is reached, Render stops building for the rest of the month, and merged work does not go live. This happened on 11 Dec 2026 while the limit was $0.

## What a build costs (measured 11 Dec 2026)

A typical build takes about 1 minute 40 seconds before the deploy step:

| Step | Time |
|------|------|
| Download build cache (~500 MB) and clone | ~16 s |
| `pnpm install` (cached) and prebuild | ~3 s |
| `vite build` | ~20 s |
| Prerender 28 public routes and their test | ~25 s (sequential, before 12 Dec) |
| `esbuild` server bundle | ~1 s |
| Compress and upload the build (includes `node_modules`) | ~32 s |

From 1 to 11 December, `main` received 258 commits (about 23 a day) and the month reached 516 minutes, so each merge costs about 2 minutes.

## Rules for everyone merging to `main`

1. **One PR per piece of work, not per tweak.** Group follow-up fixes for the same feature into one PR. Twenty small merges cost about 40 build minutes; one merge costs 2.
2. **Docs-only changes do not build.** Render ignores `docs/**`, root `*.md`, `mobile/**`, `e2e/**`, `postman/**`, `.github/**`, unit test files and test configs (Settings → Build Filters). Keep WORK_STATUS updates in `docs/` so they stay free.
3. **Merges close together are batched.** The workspace's overlapping deploy policy is **Wait**: if several merges land while a build runs, only the newest one builds next.
4. **`[skip render]`** in a merge commit title skips its build. Use it only when another merge is about to follow, because the skipped change goes live only with the next build.
5. Don't add slow steps to `pnpm run build` without checking the cost here. Keep the prerender parallel (`PRERENDER_CONCURRENCY`, default 4).

## Checking usage

Render dashboard → Billing → *Included Pipeline Minutes* and *Unbilled Charges → Pipeline Minutes*.
