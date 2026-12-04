/// <reference path="../pb_data/types.d.ts" />
// Az log varsayılanı. Yalnızca ilk kurulumda uygulanır; sonraki panel değişikliklerini ezmez.
migrate((app) => {
  const s = app.settings()
  s.logs.minLevel = 4      // WARN
  s.logs.maxDays = 3
  s.logs.logIP = false
  s.logs.logAuthId = false
  s.rateLimits.enabled = true
  s.batch.enabled = false
  // Gerçek istemci IP'si: nginx X-Real-IP yazar. Bu olmadan PocketBase herkesi nginx IP'si
  // olarak görür ve rate limit TÜM kullanıcılara ortak uygulanır.
  s.trustedProxy.headers = ["X-Real-IP"]
  s.trustedProxy.useLeftmostIP = false
  app.save(s)
}, () => {})
