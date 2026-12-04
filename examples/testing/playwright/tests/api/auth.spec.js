import { test, expect } from "../fixtures";

test.describe("Auth", () => {
  test("login returns a token and the user", async ({ anon }) => {
    const res = await anon.post("/auth/login", {
      data: { email: "alice@example.com", password: "x" },
    });
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body.token).toMatch(/^tok_/);
    expect(body.refreshToken).toMatch(/^rt_/);
    expect(body.user).toMatchObject({ email: "alice@example.com", role: "admin" });
  });

  test("login with an unknown email returns 401", async ({ anon }) => {
    const res = await anon.post("/auth/login", {
      data: { email: "nobody@example.com", password: "x" },
    });
    expect(res.status()).toBe(401);
    expect((await res.json()).error).toBe("Unauthorized");
  });

  test("a protected route without a token returns 401", async ({ anon }) => {
    const res = await anon.get("/users");
    expect(res.status()).toBe(401);
  });

  test("register creates a brand-new user with a token", async ({ anon }) => {
    const email = `pw_register_${Date.now()}@example.com`;
    const res = await anon.post("/auth/register", {
      data: { name: "PW Register", email, password: "secret123" },
    });
    expect(res.status()).toBe(201);

    const body = await res.json();
    expect(body.user.email).toBe(email);
    expect(body.user.role).toBe("user");
    expect(body.token).toBeTruthy();
  });
});
