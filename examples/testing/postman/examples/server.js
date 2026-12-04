const express = require("express");
const http = require("http");
const path = require("path");
const { WebSocketServer } = require("ws");
const app = express();
app.use(express.json());

// Serve the demo single-page UI at /app (used by the Playwright UI tests)
app.get("/app", (req, res) => res.sendFile(path.join(__dirname, "public", "app.html")));

// ── In-memory store ──────────────────────────────────────────────────
let users = [
  { id: "usr_001", name: "Alice",   email: "alice@example.com", role: "admin",  isActive: true,  createdAt: "2024-01-10T09:00:00Z" },
  { id: "usr_002", name: "Bob",     email: "bob@example.com",   role: "user",   isActive: true,  createdAt: "2024-02-14T11:30:00Z" },
  { id: "usr_003", name: "Carol",   email: "carol@example.com", role: "user",   isActive: false, createdAt: "2024-03-05T08:15:00Z" },
  { id: "usr_004", name: "Dave",    email: "dave@example.com",  role: "viewer", isActive: true,  createdAt: "2024-04-20T14:45:00Z" },
  { id: "usr_005", name: "Eve",     email: "eve@example.com",   role: "user",   isActive: true,  createdAt: "2024-05-01T10:00:00Z" },
  { id: "usr_006", name: "Frank",   email: "frank@example.com", role: "admin",  isActive: true,  createdAt: "2024-06-12T16:20:00Z" },
  { id: "usr_007", name: "Grace",   email: "grace@example.com", role: "user",   isActive: false, createdAt: "2024-07-08T07:30:00Z" },
  { id: "usr_008", name: "Hank",    email: "hank@example.com",  role: "viewer", isActive: true,  createdAt: "2024-08-22T13:10:00Z" },
  { id: "usr_009", name: "Ivy",     email: "ivy@example.com",   role: "user",   isActive: true,  createdAt: "2024-09-15T09:45:00Z" },
  { id: "usr_010", name: "Jack",    email: "jack@example.com",  role: "user",   isActive: true,  createdAt: "2024-10-30T12:00:00Z" },
  { id: "usr_011", name: "Karen",   email: "karen@example.com", role: "admin",  isActive: true,  createdAt: "2024-11-05T15:30:00Z" },
  { id: "usr_012", name: "Leo",     email: "leo@example.com",   role: "user",   isActive: false, createdAt: "2024-12-01T08:00:00Z" },
];

let items = [
  { id: "itm_001", name: "Laptop Pro",    category: "electronics", price: 1299.99, stock: 42, createdAt: "2024-01-15T10:00:00Z" },
  { id: "itm_002", name: "Wireless Mouse",category: "electronics", price: 29.99,   stock: 150,createdAt: "2024-01-20T11:00:00Z" },
  { id: "itm_003", name: "Standing Desk", category: "furniture",   price: 549.00,  stock: 18, createdAt: "2024-02-01T09:00:00Z" },
  { id: "itm_004", name: "Monitor 4K",    category: "electronics", price: 799.00,  stock: 25, createdAt: "2024-02-10T14:00:00Z" },
  { id: "itm_005", name: "Keyboard Mech", category: "electronics", price: 149.99,  stock: 60, createdAt: "2024-03-01T10:00:00Z" },
  { id: "itm_006", name: "Office Chair",  category: "furniture",   price: 399.00,  stock: 30, createdAt: "2024-03-15T12:00:00Z" },
  { id: "itm_007", name: "USB-C Hub",     category: "electronics", price: 49.99,   stock: 200,createdAt: "2024-04-01T09:00:00Z" },
  { id: "itm_008", name: "Webcam HD",     category: "electronics", price: 89.99,   stock: 75, createdAt: "2024-04-20T11:00:00Z" },
  { id: "itm_009", name: "Bookshelf",     category: "furniture",   price: 189.00,  stock: 22, createdAt: "2024-05-01T10:00:00Z" },
  { id: "itm_010", name: "Headphones",    category: "electronics", price: 249.99,  stock: 90, createdAt: "2024-05-15T13:00:00Z" },
  { id: "itm_011", name: "Desk Lamp",     category: "accessories", price: 39.99,   stock: 110,createdAt: "2024-06-01T09:00:00Z" },
  { id: "itm_012", name: "Cable Organizer",category:"accessories", price: 14.99,   stock: 300,createdAt: "2024-06-15T10:00:00Z" },
  { id: "itm_013", name: "Laptop Stand",  category: "accessories", price: 59.99,   stock: 85, createdAt: "2024-07-01T11:00:00Z" },
  { id: "itm_014", name: "Whiteboard",    category: "furniture",   price: 129.00,  stock: 14, createdAt: "2024-07-20T09:00:00Z" },
  { id: "itm_015", name: "Microphone",    category: "electronics", price: 199.99,  stock: 40, createdAt: "2024-08-01T10:00:00Z" },
];

// ── Helpers ──────────────────────────────────────────────────────────
function makeToken(userId) {
  return "tok_" + Buffer.from(userId + ":" + Date.now()).toString("base64").slice(0, 24);
}

function paginate(array, page = 1, limit = 5) {
  page  = Math.max(1, parseInt(page)  || 1);
  limit = Math.max(1, Math.min(50, parseInt(limit) || 5));
  const total      = array.length;
  const totalPages = Math.ceil(total / limit);
  const start      = (page - 1) * limit;
  const data       = array.slice(start, start + limit);
  return {
    data,
    pagination: {
      currentPage: page,
      totalPages,
      totalItems: total,
      itemsPerPage: limit,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
}

function authMiddleware(req, res, next) {
  const header = req.headers["authorization"];
  if (!header || !header.startsWith("Bearer tok_")) {
    return res.status(401).json({ error: "Unauthorized", message: "Missing or invalid Bearer token" });
  }
  next();
}

let idCounter = 100;
function newId(prefix) { return prefix + "_" + (++idCounter); }

// ── Routes ───────────────────────────────────────────────────────────

// Health check
app.get("/", (req, res) => {
  res.json({
    status: "ok",
    message: "Mock API server is running",
    endpoints: {
      auth:  ["POST /auth/register", "POST /auth/login", "POST /auth/refresh", "POST /auth/logout"],
      users: ["GET /users", "GET /users/:id", "POST /users", "PUT /users/:id", "DELETE /users/:id"],
      items: ["GET /items", "GET /items/:id", "POST /items", "PUT /items/:id", "DELETE /items/:id"],
      misc:  ["GET /slow?ms=2000", "GET /error/:code"],
      websocket: ["ws://localhost:3000/ws"],
    },
  });
});

// ── MISC (handy for testing timeouts & error handling) ───────────────
// Responds after an artificial delay — test pm.response.responseTime
app.get("/slow", (req, res) => {
  const ms = Math.min(10000, parseInt(req.query.ms) || 1500);
  setTimeout(() => res.json({ delayedMs: ms, message: "Done waiting" }), ms);
});

// Returns whatever status code you ask for — test error-path assertions
app.get("/error/:code", (req, res) => {
  const code = parseInt(req.params.code) || 500;
  res.status(code).json({ error: "Forced", message: `Forced ${code} response`, code });
});

// ── AUTH ─────────────────────────────────────────────────────────────
app.post("/auth/register", (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password)
    return res.status(400).json({ error: "Bad Request", message: "name, email, and password are required" });
  if (users.find(u => u.email === email))
    return res.status(409).json({ error: "Conflict", message: "Email already registered" });

  const user = {
    id: newId("usr"),
    name,
    email,
    role: "user",
    isActive: true,
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  const token        = makeToken(user.id);
  const refreshToken = "rt_" + Math.random().toString(36).slice(2, 18);

  res.status(201).json({ token, refreshToken, user });
});

app.post("/auth/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password)
    return res.status(400).json({ error: "Bad Request", message: "email and password are required" });

  const user = users.find(u => u.email === email);
  if (!user)
    return res.status(401).json({ error: "Unauthorized", message: "Invalid email or password" });
  if (!user.isActive)
    return res.status(403).json({ error: "Forbidden", message: "Account is deactivated" });

  const token        = makeToken(user.id);
  const refreshToken = "rt_" + Math.random().toString(36).slice(2, 18);

  res.json({ token, refreshToken, user });
});

app.post("/auth/refresh", (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken || !refreshToken.startsWith("rt_"))
    return res.status(401).json({ error: "Unauthorized", message: "Invalid refresh token" });

  // Just issue a new token — this is a mock after all
  const token = makeToken("usr_refreshed");
  res.json({ token, refreshToken });
});

app.post("/auth/logout", authMiddleware, (req, res) => {
  res.json({ success: true, message: "Logged out successfully" });
});

// ── USERS ─────────────────────────────────────────────────────────────
app.get("/users", authMiddleware, (req, res) => {
  const { page, limit, role, search } = req.query;
  let filtered = [...users];
  if (role)   filtered = filtered.filter(u => u.role === role);
  if (search) filtered = filtered.filter(u =>
    u.name.toLowerCase().includes(search.toLowerCase()) ||
    u.email.toLowerCase().includes(search.toLowerCase())
  );
  const result = paginate(filtered, page, limit);
  res.json({ users: result.data, pagination: result.pagination });
});

app.get("/users/:id", authMiddleware, (req, res) => {
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: "Not Found", message: "User not found" });
  res.json({ user });
});

app.post("/users", authMiddleware, (req, res) => {
  const { name, email, role = "user" } = req.body;
  if (!name || !email)
    return res.status(400).json({ error: "Bad Request", message: "name and email are required" });
  if (users.find(u => u.email === email))
    return res.status(409).json({ error: "Conflict", message: "Email already exists" });

  const user = { id: newId("usr"), name, email, role, isActive: true, createdAt: new Date().toISOString() };
  users.push(user);
  res.status(201).json({ user });
});

app.put("/users/:id", authMiddleware, (req, res) => {
  const idx = users.findIndex(u => u.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Not Found", message: "User not found" });
  users[idx] = { ...users[idx], ...req.body, id: users[idx].id, createdAt: users[idx].createdAt };
  res.json({ user: users[idx] });
});

app.delete("/users/:id", authMiddleware, (req, res) => {
  const idx = users.findIndex(u => u.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Not Found", message: "User not found" });
  users.splice(idx, 1);
  res.json({ success: true, message: "User deleted" });
});

// ── ITEMS ─────────────────────────────────────────────────────────────
app.get("/items", authMiddleware, (req, res) => {
  const { page, limit, category, search, minPrice, maxPrice } = req.query;
  let filtered = [...items];
  if (category) filtered = filtered.filter(i => i.category === category);
  if (search)   filtered = filtered.filter(i => i.name.toLowerCase().includes(search.toLowerCase()));
  if (minPrice) filtered = filtered.filter(i => i.price >= parseFloat(minPrice));
  if (maxPrice) filtered = filtered.filter(i => i.price <= parseFloat(maxPrice));

  const result = paginate(filtered, page, limit);
  res.json({ items: result.data, pagination: result.pagination });
});

app.get("/items/:id", authMiddleware, (req, res) => {
  const item = items.find(i => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Not Found", message: "Item not found" });
  res.json({ item });
});

app.post("/items", authMiddleware, (req, res) => {
  const { name, category, price, stock = 0 } = req.body;
  if (!name || !category || price == null)
    return res.status(400).json({ error: "Bad Request", message: "name, category, and price are required" });

  const item = { id: newId("itm"), name, category, price: parseFloat(price), stock: parseInt(stock), createdAt: new Date().toISOString() };
  items.push(item);
  res.status(201).json({ item });
});

app.put("/items/:id", authMiddleware, (req, res) => {
  const idx = items.findIndex(i => i.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Not Found", message: "Item not found" });
  items[idx] = { ...items[idx], ...req.body, id: items[idx].id, createdAt: items[idx].createdAt };
  res.json({ item: items[idx] });
});

app.delete("/items/:id", authMiddleware, (req, res) => {
  const idx = items.findIndex(i => i.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Not Found", message: "Item not found" });
  items.splice(idx, 1);
  res.json({ success: true, message: "Item deleted" });
});

// ── WEBSOCKET ─────────────────────────────────────────────────────────
// Postman can connect to ws://localhost:3000/ws and exchange messages.
// Behaviour:
//   • On connect      → server sends a {type:"welcome"} message
//   • Send any text    → echoed back as {type:"echo", data:...}
//   • Send {"type":"ping"}        → replies {type:"pong"}
//   • Send {"type":"subscribe"}   → starts a price ticker (1 msg/sec)
//   • Send {"type":"unsubscribe"} → stops the ticker
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws) => {
  let ticker = null;
  ws.send(JSON.stringify({ type: "welcome", message: "Connected to mock WS", time: new Date().toISOString() }));

  ws.on("message", (raw) => {
    const text = raw.toString();
    let msg;
    try { msg = JSON.parse(text); } catch { msg = null; }

    if (msg && msg.type === "ping") {
      ws.send(JSON.stringify({ type: "pong", time: new Date().toISOString() }));
      return;
    }
    if (msg && msg.type === "subscribe") {
      if (ticker) clearInterval(ticker);
      ticker = setInterval(() => {
        const price = (1000 + Math.random() * 100).toFixed(2);
        ws.send(JSON.stringify({ type: "tick", symbol: "ACME", price: Number(price), time: new Date().toISOString() }));
      }, 1000);
      ws.send(JSON.stringify({ type: "subscribed", symbol: "ACME" }));
      return;
    }
    if (msg && msg.type === "unsubscribe") {
      if (ticker) { clearInterval(ticker); ticker = null; }
      ws.send(JSON.stringify({ type: "unsubscribed" }));
      return;
    }
    // Default: echo
    ws.send(JSON.stringify({ type: "echo", data: msg ?? text, time: new Date().toISOString() }));
  });

  ws.on("close", () => { if (ticker) clearInterval(ticker); });
});

// ── Start ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🚀 Mock API server running at http://localhost:${PORT}`);
  console.log(`\nEndpoints:`);
  console.log(`  POST   /auth/register`);
  console.log(`  POST   /auth/login`);
  console.log(`  POST   /auth/refresh`);
  console.log(`  POST   /auth/logout      (auth required)`);
  console.log(`  GET    /users            (auth required) ?page=1&limit=5&role=admin&search=alice`);
  console.log(`  GET    /users/:id        (auth required)`);
  console.log(`  POST   /users            (auth required)`);
  console.log(`  PUT    /users/:id        (auth required)`);
  console.log(`  DELETE /users/:id        (auth required)`);
  console.log(`  GET    /items            (auth required) ?page=1&limit=5&category=electronics&minPrice=50`);
  console.log(`  GET    /items/:id        (auth required)`);
  console.log(`  POST   /items            (auth required)`);
  console.log(`  PUT    /items/:id        (auth required)`);
  console.log(`  DELETE /items/:id        (auth required)`);
  console.log(`  GET    /slow?ms=2000     (artificial delay)`);
  console.log(`  GET    /error/:code      (forced status code)`);
  console.log(`\nWebSocket:`);
  console.log(`  ws://localhost:${PORT}/ws  (echo / ping-pong / price ticker)\n`);
});
