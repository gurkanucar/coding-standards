/// <reference path="../pb_data/types.d.ts" />

// Her callback izoledir: yardımcıları callback içinde require() ile yükle.
onBootstrap((e) => {
  e.next()
  // Cron ifadeleri varsayılan UTC'dir; Türkiye saatine çek.
  e.app.cron().setTimezone(new Timezone("Europe/Istanbul"))
  try { require(`${__hooks}/lib/mail.js`).applyFromEnv(e.app) }
  catch (err) { e.app.logger().error("SMTP setup failed", "error", String(err)) }
})

// Örnek: her gün 03:30 (Türkiye saati)
cronAdd("app_daily_cleanup", "30 3 * * *", () => {
  // require(`${__hooks}/lib/cleanup.js`).run($app)
})
