FROM alpine:3.25.0

ARG PB_VERSION=0.43.0
# Varsayılan VERME: BuildKit derlenen platformu (amd64/arm64) kendisi doldurur.
# Varsayılan yazılırsa ARM sunucuya amd64 ikilisi gelir ve emülasyonla yavaş çalışır.
ARG TARGETARCH

# tzdata olmadan Go saat dilimini yükleyemez ve sessizce UTC'ye döner.
RUN apk add --no-cache ca-certificates tzdata wget unzip \
 && wget -q -O /tmp/pb.zip \
      "https://ganigeorgiev.com/meta/pocketbase/pocketbase/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" \
 && unzip /tmp/pb.zip -d /pb && rm /tmp/pb.zip && chmod +x /pb/pocketbase

ENV TZ=Europe/Istanbul

COPY pb_migrations /pb/pb_migrations
COPY pb_hooks /pb/pb_hooks
COPY entrypoint.sh /pb/entrypoint.sh
RUN chmod +x /pb/entrypoint.sh

EXPOSE 8090
ENTRYPOINT ["/pb/entrypoint.sh"]
