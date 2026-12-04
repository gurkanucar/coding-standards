// SMTP ayarını env'den uygular. APP_ENV=test → Mailpit, aksi halde SMTP_HOST varsa gerçek SMTP.
function applyFromEnv(app) {
  const env = (k, d) => $os.getenv(k) || d || ""
  const s = app.settings()

  if (env("APP_ENV") === "test") {
    s.smtp.enabled = true
    s.smtp.host = env("MAILPIT_HOST", "myapp-mailpit")
    s.smtp.port = 1025
    s.smtp.username = ""
    s.smtp.password = ""
    s.smtp.tls = false
  } else if (env("SMTP_HOST")) {
    s.smtp.enabled = true
    s.smtp.host = env("SMTP_HOST")
    s.smtp.port = parseInt(env("SMTP_PORT", "587"), 10)
    s.smtp.username = env("SMTP_USERNAME")
    s.smtp.password = env("SMTP_PASSWORD")
    s.smtp.tls = env("SMTP_TLS") === "true"
  } else {
    s.smtp.enabled = false
  }

  if (env("MAIL_FROM_ADDRESS")) s.meta.senderAddress = env("MAIL_FROM_ADDRESS")
  if (env("MAIL_FROM_NAME")) s.meta.senderName = env("MAIL_FROM_NAME")
  if (env("APP_URL")) s.meta.appURL = env("APP_URL")
  if (env("APP_NAME")) s.meta.appName = env("APP_NAME") // e-postalardaki "Acme" yerine

  app.save(s)
}

module.exports = { applyFromEnv }
