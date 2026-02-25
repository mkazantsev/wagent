# Weather Agent (wagent)

Conversational weather assistant: Next.js 16 + Convex backend + Clerk auth + Groq LLM + Open-Meteo API.

## Cursor Cloud specific instructions

### Services overview

| Service | Purpose | Required env vars |
|---|---|---|
| Next.js dev server | Frontend (`npm run dev`, port 3000) | `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` |
| Convex dev server | Backend/DB (`npx convex dev`) | `CLERK_JWT_ISSUER_DOMAIN` (set in Convex dashboard) |
| Clerk | Auth provider (external SaaS) | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SECRET`, `CLERK_JWT_ISSUER_DOMAIN` |
| Groq | LLM inference (external SaaS) | `GROQ_API_KEY` |
| Open-Meteo | Weather data (external, free, no key) | — |

### Running locally

1. **Convex**: `npx convex dev` — starts the Convex backend dev server. Must run continuously in its own terminal.
2. **Next.js**: `npm run dev` — starts the frontend on port 3000. Must run concurrently with Convex.

Both processes must be running for the app to work end-to-end.

### Gotchas

- **Clerk middleware runs on every route**: The root middleware (`proxy.ts`) applies Clerk auth to all requests. Without valid `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`, the dev server returns 500 on every page.
- **`next build` also requires valid Clerk keys**: Clerk validates the publishable key format at build time. Placeholder values cause build failure during static page generation.
- **No `.env.example` file**: The README references one but it's gitignored. Required vars: `NEXT_PUBLIC_CONVEX_URL`, `CLERK_WEBHOOK_SECRET`, `CLERK_JWT_ISSUER_DOMAIN`, `GROQ_API_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`.
- **Convex `_generated/` files**: Already committed. Running `npx convex dev` regenerates them; they may show as modified in git.
- **Lint**: `npm run lint` (runs `eslint`). Pre-existing lint warnings/errors exist in the repo.
- **No automated tests**: The repo has no test framework or test files configured.
- **Package manager**: npm (lockfile is `package-lock.json`).
