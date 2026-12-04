# Docker ve Nginx ile Production Deploy

[🇬🇧 English](docker-nginx-deployment.md) | 🇹🇷 Türkçe

Production container'ı Vite uygulamasını Node ve pnpm ile build eder, ardından Nginx üzerinden yalnızca üretilen statik dosyaları sunar.

## Dosyalar

```text
.
├── .dockerignore
├── Dockerfile
├── compose.yaml
└── docker/
    └── nginx.conf
```

## Multi-stage image

Multi-stage bir Dockerfile kullanılır. İlk aşama lockfile'da sabitlenmiş dependency'leri kurar ve production build'ini çalıştırır (örneğin `pnpm build:production`). İkinci aşama Nginx'i ve kopyalanan `dist` klasörünü içerir. Node.js, kaynak dosyalar, development dependency'leri ve pnpm runtime image'ına kopyalanmaz.

```mermaid
flowchart LR
    subgraph BUILD["Build aşaması: Node + pnpm"]
        I["pnpm install<br/>--ignore-scripts"] --> P["pnpm build:production"]
        P --> D["dist/"]
    end
    subgraph RUN["Runtime aşaması: Nginx"]
        N["Nginx + dist/"]
    end
    D -->|"kopyalanır"| N
```

Kurulum adımı manifest ve lockfile ile birlikte `pnpm-workspace.yaml` dosyasını da kopyalar, çünkü pnpm ayarlarını oradan okur. Kurulum `--ignore-scripts` ile çalışır: Git hook'larını kuran bir `prepare` hook'u başarısız olur, çünkü `.dockerignore` `.git` klasörünü build context'inin dışında tutar.

Image'ı build et:

```bash
docker build -t my-app .
```

Çalıştır:

```bash
docker run --rm -p 8080:80 my-app
```

Ardından `http://localhost:8080` adresini aç.

Alternatif olarak:

```bash
docker compose up --build
```

## Build zamanı environment değerleri

Vite public environment değerlerini build sırasında koda gömer. Build edilmiş bir container'a `-e VITE_API_BASE_URL=...` vermek JavaScript dosyalarını yeniden yazmaz.

Deploy değerleri build argümanı olarak verilir:

```bash
docker build \
  --build-arg VITE_API_BASE_URL=https://api.example.com \
  --build-arg VITE_FEATURE_MOCK_API=false \
  -t my-app .
```

Bu değerler tarayıcıya açık konfigürasyondur ve asla secret içermez. Production varsayılanları mock'lamayı (örneğin MSW) kapatmalıdır. Bkz. [Environment Konfigürasyonu](environment-configuration.tr.md).

## Nginx davranışı

`docker/nginx.conf` şunları sağlar:

- React Router deep link fallback'i için `try_files $uri $uri/ /index.html`;
- hash'li statik asset'ler için uzun süreli cache;
- `index.html` için no-cache davranışı;
- gzip sıkıştırma;
- temel güvenlik header'ları;
- container health check'leri için `/healthz`.

SPA fallback'i olmadan `/products?q=phone&page=2` adresini doğrudan açmak, Nginx'ten fiziksel bir dosya ister. Nginx, React Router'ın route'u render etmesine izin vermek yerine kendi 404 sayfasını döner.

```mermaid
flowchart TD
    Q["GET /products?q=phone&page=2"] --> A{"$uri var mı?"}
    A -- evet --> F["Dosya sunulur"]
    A -- hayır --> B{"$uri/ var mı?"}
    B -- evet --> F
    B -- hayır --> I["/index.html sunulur"]
    I --> RR["React Router route'u render eder"]
```

## Statik hosting'de aynı fallback

Nginx build'i sunmanın bir yoludur; `dist/` klasörünü statik bir hosting'e koymak başka bir yoldur ve o hosting'de `try_files` yoktur. `public/_redirects` aynı kuralı Netlify ve Cloudflare Pages'in okuduğu formatta tanımlar:

```text
/*  /index.html  200
```

Statik bir asset olarak gelir; Nginx tarafında hiçbir maliyeti yoktur ve build bir gün o şekilde deploy edilirse hazırda bekler. Redirect yerine `200` kullanmak önemlidir: 302 adres çubuğunu yeniden yazar, liste sayfaları ise filtrelerini URL'de tutar (bkz. [Liste State'i için URL Search Parametreleri](url-search-params.tr.md)).

## Doğrulama

```bash
curl --fail http://localhost:8080/healthz
curl --fail http://localhost:8080/products?q=phone
```

İlk cevap `ok` olmalı; ikincisi uygulamanın HTML'ini dönmelidir.

## Referanslar

- [Docker multi-stage builds](https://docs.docker.com/build/building/multi-stage/)
- [Nginx `try_files`](https://nginx.org/en/docs/http/ngx_http_core_module.html#try_files)
