/**
 * Page Object Model for the demo SPA served at /app.
 * Selectors live here so specs read like user intent.
 */
export class UsersPage {
  constructor(page) {
    this.page = page;
    this.heading = page.getByRole("heading", { name: "Dashboard" });
    this.nameInput = page.getByLabel("Name");
    this.emailInput = page.getByLabel("Email");
    this.saveButton = page.getByRole("button", { name: "Save" });
    this.table = page.getByRole("table");
  }

  async goto() {
    await this.page.goto("/app");
    await this.heading.waitFor();
  }

  async createUser({ name, email }) {
    await this.nameInput.fill(name);
    await this.emailInput.fill(email);
    await this.saveButton.click();
  }

  // A table row located by the user's email.
  row(email) {
    return this.table.getByRole("row", { name: new RegExp(email) });
  }

  async deleteUser(email) {
    await this.row(email).getByRole("button", { name: "Delete" }).click();
  }
}
