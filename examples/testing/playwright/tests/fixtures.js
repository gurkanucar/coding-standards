import { test as base, request, expect } from "@playwright/test";

/**
 * Custom fixtures that give every test an authenticated API context.
 *
 *  • authToken — worker-scoped: logs in ONCE per worker and reuses the token.
 *  • api       — a request context with the Bearer token pre-attached.
 *  • anon      — a request context with NO auth (for 401 / login tests).
 *
 * Usage:  test("...", async ({ api }) => { await api.get("/users"); });
 */
export const test = base.extend({
  // Log in once per worker process (not once per test) — fast and realistic.
  authToken: [
    async ({}, use, workerInfo) => {
      const baseURL = workerInfo.project.use.baseURL;
      const ctx = await request.newContext({ baseURL });
      const res = await ctx.post("/auth/login", {
        data: { email: "alice@example.com", password: "any-password-works" },
      });
      if (!res.ok()) throw new Error(`Login failed: ${res.status()}`);
      const { token } = await res.json();
      await ctx.dispose();
      await use(token);
    },
    { scope: "worker" },
  ],

  // Authenticated request context, fresh per test.
  api: async ({ authToken, baseURL }, use) => {
    const ctx = await request.newContext({
      baseURL,
      extraHTTPHeaders: {
        Authorization: `Bearer ${authToken}`,
        "Content-Type": "application/json",
      },
    });
    await use(ctx);
    await ctx.dispose();
  },

  // Unauthenticated context for negative tests.
  anon: async ({ baseURL }, use) => {
    const ctx = await request.newContext({ baseURL });
    await use(ctx);
    await ctx.dispose();
  },
});

export { expect };
