import { test as setup, expect } from "@playwright/test";

/**
 * Browser login that runs ONCE, then saves the session (localStorage token)
 * to .auth/user.json. Every UI test reuses it, so we log in a single time.
 */
const authFile = ".auth/user.json";

setup("authenticate", async ({ page }) => {
  await page.goto("/app");

  // The SPA shows the login screen when there's no saved token.
  await page.getByLabel("Email").fill("alice@example.com");
  await page.getByLabel("Password").fill("any-password-works");
  await page.getByRole("button", { name: "Sign in" }).click();

  // Wait for the post-login screen so the session is established before saving.
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();

  await page.context().storageState({ path: authFile });
});
