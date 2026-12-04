import { test, expect } from "../fixtures";

test.describe("Users", () => {
  test("list is paginated", async ({ api }) => {
    const res = await api.get("/users?page=1&limit=5");
    expect(res.ok()).toBeTruthy();

    const body = await res.json();
    expect(Array.isArray(body.users)).toBe(true);
    expect(body.users.length).toBeLessThanOrEqual(5);
    expect(body.pagination).toMatchObject({ currentPage: 1 });
    expect(body.pagination.totalItems).toBeGreaterThan(0);
  });

  test("filter by role returns only that role", async ({ api }) => {
    const res = await api.get("/users?role=admin&limit=10");
    const { users } = await res.json();
    expect(users.length).toBeGreaterThan(0);
    for (const u of users) expect(u.role).toBe("admin");
  });

  test("getting a missing user returns 404", async ({ api }) => {
    const res = await api.get("/users/usr_nonexistent");
    expect(res.status()).toBe(404);
  });

  // The headline flow: create → read → update → delete, all chained on a real id.
  test("full lifecycle: create → read → update → delete", async ({ api }) => {
    const email = `pw_${Date.now()}@example.com`;

    // CREATE
    const created = await api.post("/users", {
      data: { name: "PW User", email, role: "viewer" },
    });
    expect(created.status()).toBe(201);
    const { user } = await created.json();
    expect(user.id).toBeTruthy();
    expect(user.isActive).toBe(true);

    // READ
    const read = await api.get(`/users/${user.id}`);
    expect(read.ok()).toBeTruthy();
    expect((await read.json()).user.email).toBe(email);

    // UPDATE
    const updated = await api.put(`/users/${user.id}`, {
      data: { name: "PW Updated", role: "user" },
    });
    expect(updated.ok()).toBeTruthy();
    const updatedBody = await updated.json();
    expect(updatedBody.user.name).toBe("PW Updated");
    expect(updatedBody.user.id).toBe(user.id); // id never changes

    // DELETE
    const deleted = await api.delete(`/users/${user.id}`);
    expect((await deleted.json()).success).toBe(true);

    // CONFIRM GONE
    const gone = await api.get(`/users/${user.id}`);
    expect(gone.status()).toBe(404);
  });

  test("creating a duplicate email returns 409", async ({ api }) => {
    const res = await api.post("/users", {
      data: { name: "Dup", email: "alice@example.com" },
    });
    expect(res.status()).toBe(409);
  });
});
