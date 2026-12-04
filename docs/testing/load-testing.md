# Load Testing and Performance

🇬🇧 English | [🇹🇷 Türkçe](load-testing.tr.md)

This doc lists the steps for measuring how well API endpoints hold up under load, finding bottlenecks and improving database performance. Functional tests are covered in [backend-testing.md](backend-testing.md), [api-testing-postman.md](api-testing-postman.md) and [e2e-testing-playwright.md](e2e-testing-playwright.md); this doc deals only with load and performance.

## 1. Test tools and starting metrics

- **Tool:** `k6` or a similar load testing tool.
- **Starting load:** Start at 100 TPS (transactions per second).
- **Target time:** At high TPS targets (e.g. 1000 TPS), the maximum response time (latency) must be **50 ms or less** (especially with caching in place).

## 2. Test stages and order (isolation strategy)

To find where a problem comes from (network, application, DB), run the tests in order of complexity:

1. **Baseline test:**
   - **Endpoint:** `/healthcheck`
   - **Goal:** See the response time and network latency of the application at its emptiest.
2. **No-IO tests:**
   - Endpoints that do not touch the database and only compute something or return static data.
   - **Goal:** Measure the raw capacity (CPU/RAM) of the application server.
3. **Read-heavy DB tests:**
   - **Endpoint:** `/get` and `/list`
   - **Goal:** Measure database read performance.
4. **Write-heavy DB tests:**
   - **Endpoint:** `create` / `update`
   - **Note:** These operations grow the database the most and can cause locks. Watch them closely.
5. **Complex operations:**
   - Scenarios with heavy business logic (complex APIs) are tested last.

During the test, watch CPU, memory and connection pool usage of both the application and the database; metrics and dashboards are covered in [../backend/observability.md](../backend/observability.md). The k6 output alone does not tell you where the bottleneck is.

## 3. Capacity planning and scaling

- **Single instance capacity:** First find the maximum load a **single instance (pod/container)** can handle.
- **Gradual increase:** Once the single instance limit is known, add instances (scale out) and repeat the test.
- **Stopping point:** For example, push the maximum capacity with 4 instances; the point where the `Error Rate` rises or `Latency` becomes unacceptable is taken as "the system's limit".

## 4. Setting targets (realistic scenarios)

Load testing has no natural end, so set customer-driven targets instead of aiming for "infinite scale":

- **Current traffic analysis:** Find the maximum traffic the application receives today.
- **Safety margin:** Handling **x2 or x3** the expected peak traffic is usually enough.
- **Stress test:** To find the breaking point, **x10** the peak traffic can be tried.

## 5. Database and optimization strategies

If the results show the bottleneck is in the database, follow these steps:

- **Execution plan analysis:** Look at the `EXPLAIN ANALYZE` output of slow queries.
- **Indexing:** Add the missing indexes the query plan points to.
- **Caching:**
  - If DB tuning and indexes already give enough performance (the live load is low), a cache may not be needed.
  - At high loads such as 1000 TPS with response times under 50 ms, however, a **cache** is required.

Query tuning (N+1, indexes, pagination) is covered in [../backend/persistence-and-queries.md](../backend/persistence-and-queries.md), and when and how to use a cache in [../backend/caching-and-otp.md](../backend/caching-and-otp.md).

## 6. Percentiles: p50, p90, p95, p99 and max

- **p50 (median):** The value in the exact middle of all requests. Half of the users got a faster response, the other half a slower one.
- **p90:** 90% of requests completed faster than this. It ignores the slowest 10% (momentary hiccups).
- **p95 (the gold standard):** 95% of requests are below this time. Only the slowest 5% (exceptional cases) are left out. Performance targets are usually set here.
- **p99 (critical):** 99% of requests are faster than this. It shows the worst case almost every user experiences. Very critical systems (finance, banking) look at this one.
- **Max:** The slowest request the system received. It can sometimes take 10 seconds because of a momentary network drop, so it can be misleading.

In short: p95 = 50 ms means "95 out of every 100 people visiting my site got their response in 50 milliseconds or less".

## 7. Example k6 script

```js
import http from 'k6/http';
import { check, sleep, group } from 'k6';

// Test configuration
export const options = {
  // 1. Load scenario (stages)
  // "Start slowly, then load up" strategy
  stages: [
    { duration: '30s', target: 10 },  // Warm-up: ramp up to 10 users over 30 seconds
    { duration: '1m',  target: 50 },  // Load: 50 users for 1 minute (about 50 TPS)
    { duration: '1m',  target: 100 }, // Stress: ramp up to 100 users (about 100 TPS)
    { duration: '30s', target: 0 },   // Cool-down: wind the test down slowly
  ],

  // 2. Success criteria (thresholds)
  // Based on the "maximum API response around 50 ms" target
  thresholds: {
    // The overall error rate must be below 1%
    http_req_failed: ['rate<0.01'], 
    
    // 95% of requests must finish under 50 ms (strict rule)
    // If this is not met, the test fails.
    http_req_duration: ['p(95)<50'], 
  },
};

// Base URL under test (change as needed)
const BASE_URL = 'http://localhost:8080';

export default function () {
  
  // A. Healthcheck test (no IO / light load)
  group('Healthcheck (No-IO)', function () {
    const res = http.get(`${BASE_URL}/healthcheck`);
    
    check(res, {
      'status is 200': (r) => r.status === 200,
    });
  });

  // B. DB read test (/list or /get)
  group('API List (DB Read)', function () {
    // Call an endpoint that hits the DB here
    const res = http.get(`${BASE_URL}/api/v1/products`);

    check(res, {
      'status is 200': (r) => r.status === 200,
      // A content check can be added too (optional)
      'body size > 0': (r) => r.body.length > 0,
    });
  });

  // Each virtual user (VU) waits 1 second between iterations.
  // 100 VUs = roughly 100 requests per second (TPS).
  sleep(1);
}

// k6 run load_test.js
```

Save the script as `load_test.js` and run it with `k6 run load_test.js`.

### VU count and the real request rate

"100 VUs ≈ 100 TPS" is an approximation. In a script with `sleep(1)`, each VU finishes an iteration in about `1 s + response time`, so the iteration rate is roughly `VUs ÷ (1 s + response time)`. The script above sends 2 requests per iteration (healthcheck and list), so the real request rate is about twice that. As response times grow, the rate drops.

When you need an exact rate, use k6's `constant-arrival-rate` executor. It starts a fixed number of iterations per second regardless of response time, so `sleep(1)` is not needed:

```js
export const options = {
  scenarios: {
    steady_load: {
      executor: 'constant-arrival-rate',
      rate: 100,           // iterations started per timeUnit
      timeUnit: '1s',
      duration: '2m',
      preAllocatedVUs: 50, // VUs prepared up front
      maxVUs: 200,         // k6 opens at most this many VUs if responses slow down
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<50'],
  },
};
```

`rate` counts iterations; with a script that sends 2 requests per iteration, `rate: 100` means about 200 requests per second.
