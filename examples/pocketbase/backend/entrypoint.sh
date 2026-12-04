#!/bin/sh
set -e

# Şifreleme anahtarı HER komuta verilmeli: ilk açılışta serve ayarları şifreler;
# sonraki başlangıçta migrate/superuser anahtarsız çalışırsa
# "invalid settings db data or missing encryption key" ile konteyner döngüde çöker.
ENC=""
[ -n "$PB_ENCRYPTION_KEY" ] && ENC="--encryptionEnv=PB_ENCRYPTION_KEY"
COMMON="--dir=/pb/pb_data $ENC"

/pb/pocketbase migrate up $COMMON --migrationsDir=/pb/pb_migrations

if [ -n "$PB_ADMIN_EMAIL" ] && [ -n "$PB_ADMIN_PASSWORD" ]; then
  /pb/pocketbase superuser upsert "$PB_ADMIN_EMAIL" "$PB_ADMIN_PASSWORD" $COMMON
fi

# --dev YOK: dev modu tüm SQL'i stdout'a yazar.
exec /pb/pocketbase serve --http=0.0.0.0:8090 $COMMON \
  --migrationsDir=/pb/pb_migrations --hooksDir=/pb/pb_hooks
