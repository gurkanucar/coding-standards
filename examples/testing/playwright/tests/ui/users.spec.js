import { test, expect } from "@playwright/test";
import { UsersPage } from "./pages/UsersPage";

/**
 * UI CRUD flow through a real browser, reusing the saved login from
 * auth.setup.js — so there are no login steps here.
 * Run headed to watch it:  pnpm test:headed
 */
test.describe("Users (UI)", () => {
  test("table loads with existing users", async ({ page }) => {
    const users = new UsersPage(page);
    await users.goto();
    await expect(users.row("alice@example.com")).toBeVisible();
  });

  test("create then delete a user from the table", async ({ page }) => {
    const users = new UsersPage(page);
    const email = `pw_ui_${Date.now()}@example.com`;

    await users.goto();

    // CREATE — fill the form, save, expect a new row
    await users.createUser({ name: "PW UI User", email });
    await expect(users.row(email)).toBeVisible();

    // DELETE — remove the row, expect it gone
    await users.deleteUser(email);
    await expect(users.row(email)).toHaveCount(0);
  });
});
