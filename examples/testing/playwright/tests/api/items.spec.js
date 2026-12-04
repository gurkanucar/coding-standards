import { test, expect } from "../fixtures";

test.describe("Items", () => {
  test("filter by category", async ({ api }) => {
    const res = await api.get("/items?category=electronics&limit=10");
    const { items } = await res.json();
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) expect(i.category).toBe("electronics");
  });

  test("filter by price range", async ({ api }) => {
    const res = await api.get("/items?minPrice=50&maxPrice=300");
    const { items } = await res.json();
    for (const i of items) {
      expect(i.price).toBeGreaterThanOrEqual(50);
      expect(i.price).toBeLessThanOrEqual(300);
    }
  });

  test("full lifecycle: create → update stock → delete", async ({ api }) => {
    // CREATE
    const created = await api.post("/items", {
      data: { name: "PW Speaker", category: "electronics", price: 79.99, stock: 50 },
    });
    expect(created.status()).toBe(201);
    const { item } = await created.json();
    expect(item.price).toBe(79.99);

    // UPDATE (restock + reprice)
    const updated = await api.put(`/items/${item.id}`, {
      data: { stock: 999, price: 1199.99 },
    });
    const updatedItem = (await updated.json()).item;
    expect(updatedItem.stock).toBe(999);
    expect(updatedItem.price).toBe(1199.99);

    // DELETE
    const deleted = await api.delete(`/items/${item.id}`);
    expect((await deleted.json()).success).toBe(true);
  });

  test("creating an item without required fields returns 400", async ({ api }) => {
    const res = await api.post("/items", { data: { name: "Incomplete" } });
    expect(res.status()).toBe(400);
  });
});
