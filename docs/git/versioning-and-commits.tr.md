# Versiyonlama ve Commit Mesajları

[🇬🇧 English](versioning-and-commits.md) | 🇹🇷 Türkçe

Bu doküman sürümlerin nasıl numaralandırıldığını ve commit mesajlarının nasıl yazıldığını tanımlar. İki kural birbirine bağlıdır: her sürümün bir Semantic Version'ı (`MAJOR.MINOR.PATCH`) vardır ve her commit Conventional Commits'e uyar; böylece bir sonraki versiyon elle karar verilmek yerine commit geçmişinden hesaplanır. Kurallar dilden bağımsız olarak her projede geçerlidir: backend servisleri, frontend'ler, mobil uygulamalar ve kütüphaneler.

## Hızlı kontrol listesi

- [ ] Her sürümün `MAJOR.MINOR.PATCH` biçiminde bir versiyonu vardır ve git'te `vMAJOR.MINOR.PATCH` olarak tag'lenir.
- [ ] Kırıcı değişiklik → MAJOR, geriye uyumlu özellik → MINOR, geriye uyumlu düzeltme → PATCH.
- [ ] Pre-release ve build ekleri üç parçalı çekirdeğin arkasına eklenir, asla onun yerine geçmez.
- [ ] Her commit mesajı `type(scope): description` biçimindedir.
- [ ] Mesajlar kısadır: tek bir başlık satırı, emir kipi, küçük harf, sonda nokta yok.
- [ ] Kırıcı değişiklikler `!` ya da `BREAKING CHANGE:` footer'ı ile işaretlenir.
- [ ] Commit formatı CI'da kontrol edilir; versiyon ve changelog commit'lerden üretilir.

## Semantic Versioning

Bir versiyonun üç sayısı vardır: `MAJOR.MINOR.PATCH`.

| Parça | Ne zaman artar | Örnek |
| --- | --- | --- |
| MAJOR | Açık sözleşmede (API, event şeması, kütüphane arayüzü) geriye uyumsuz bir değişiklik | `1.7.3` → `2.0.0` |
| MINOR | Geriye uyumlu yeni bir özellik | `1.7.3` → `1.8.0` |
| PATCH | Geriye uyumlu bir bug düzeltmesi | `1.7.3` → `1.7.4` |

Bir parça arttığında sağındaki parçalar sıfırlanır. Versiyon, sana bağımlı olan herkese verilen bir sözdür: MINOR ya da PATCH yükseltmesi, onların kodunu değiştirmeden güvenle alınabilmelidir.

**Neyin kırıcı olduğuna** değişikliğin boyutu değil, açık sözleşme karar verir. Bir alanı silmek ya da yeniden adlandırmak, opsiyonel bir istek alanını zorunlu yapmak, bir tipi ya da hata kodunu değiştirmek veya bir endpoint'i kaldırmak kırıcıdır. Opsiyonel bir alan ya da yeni bir endpoint eklemek kırıcı değildir. HTTP API'lerinde kırıcı bir değişikliğin ne zaman yeni bir API versiyonu (`/v2`) gerektirdiği [../api/rest/rest-api-design.tr.md](../api/rest/rest-api-design.tr.md) içinde anlatılır.

### Pre-release ve build ekleri

Çekirdek her zaman üç parçadır. Ek bilgi bir ek (suffix) olarak eklenir:

| Biçim | Anlamı | Örnek |
| --- | --- | --- |
| `-<pre-release>` | Henüz son hali olmayan bir versiyon | `2.0.0-rc.1`, `2.0.0-beta.3` |
| `+<build>` | Build metadata'sı; sürümü değil build'i tanımlar | `1.4.2+build.57`, `1.4.2+sha.3f9c2a1` |

Sıralama kuralları:

- Pre-release, son versiyondan küçüktür: `2.0.0-rc.1` < `2.0.0-rc.2` < `2.0.0`.
- Versiyonlar karşılaştırılırken build metadata'sı yok sayılır: `1.4.2+build.57` ile `1.4.2+build.58` aynı sürümdür.

```text
✅ 2.0.0-rc.1      ✅ 1.4.2+build.57      ✅ 1.4.2
❌ 2.0-rc1         ❌ 1.4.2.57            ❌ v1.4   (the core must have three parts)
```

**1.0.0'dan önce** (`0.y.z`) sözleşme kararlı sayılmaz. İlk gerçek consumer ona bağımlı olduğunda `1.0.0`'a geçilir.

**Tag'ler:** sürümler git'te `v1.4.2` olarak tag'lenir. Aynı versiyon uygulamada da gösterilir (health/info endpoint'i, hakkında ekranı, log'lar); böylece bir bug raporu tam olarak hangi koda ait olduğuyla eşleştirilebilir.

## Conventional Commits

Her commit mesajı şu biçimdedir:

```text
type(scope): description

[optional body]

[optional footer]
```

- **type**: değişikliğin türü (aşağıdaki tablo).
- **scope** (opsiyonel): kodun alanı; `auth`, `orders`, `api`, `deps` gibi.
- **description**: commit'in ne yaptığı, emir kipiyle ("added" ya da "adds" değil, "add").

### Commit türleri

| Tür | Ne için | Versiyon etkisi |
| --- | --- | --- |
| `feat` | Kullanıcıya ya da API consumer'ına yeni bir özellik | MINOR |
| `fix` | Bir bug düzeltmesi | PATCH |
| `perf` | Davranışı değiştirmeyen bir performans iyileştirmesi | PATCH |
| `refactor` | Ne bug düzelten ne özellik ekleyen kod değişikliği | yok |
| `docs` | Sadece dokümantasyon | yok |
| `test` | Test eklemek ya da düzeltmek | yok |
| `style` | Biçim, boşluk; kodun anlamı değişmez | yok |
| `build` | Build sistemi ya da dependency'ler | yok |
| `ci` | CI konfigürasyonu | yok |
| `chore` | Kaynağa ya da testlere dokunmayan diğer bakım işleri | yok |
| `revert` | Önceki bir commit'i geri alır | geri alınan commit'e bağlı |

type/scope'tan sonra `!` taşıyan ya da `BREAKING CHANGE:` footer'ı olan her tür MAJOR artışıdır.

### Commit'lerden versiyona

| Commit | Artış |
| --- | --- |
| `fix: ...` | PATCH |
| `feat: ...` | MINOR |
| `feat!: ...`, `fix!: ...` ya da `BREAKING CHANGE:` footer'ı olan herhangi bir commit | MAJOR |

Son sürümden bu yana gelen commit'ler arasında en büyük artış kazanır. `1.4.2`'den başlayarak:

```text
fix(orders): round totals to two decimals
docs: describe the export endpoint
feat(reports): add weekly attendance report
fix(auth): reject expired refresh tokens
→ next version: 1.5.0  (one feat, so MINOR)
```

## Mesajları kısa tut

**Kural: bir commit mesajı tek, kısa bir başlık satırıdır.** Neyin değiştiğini söyler; nasıl değiştiğini diff gösterir. `git log --oneline` ya da üretilmiş bir changelog'a bakan biri her satırı bir bakışta anlamalıdır.

- Başlık satırı yaklaşık 72 karakterin altında.
- Emir kipi, iki noktadan sonra küçük harf, sonda nokta yok.
- Her commit'te tek bir mantıksal değişiklik. Başlıkta "and" gerekiyorsa muhtemelen iki commit'tir.
- Body sadece *neden* başlıktan ve diff'ten anlaşılmıyorsa eklenir (bir workaround, açık olmayan bir karar, bir olaya link). Birkaç satırı geçmez.
- Footer sadece `BREAKING CHANGE:` ve issue referansları (`Refs: #123`) için kullanılır. Başka kalıp satır eklenmez.

İyi:

```text
feat(auth): add refresh token rotation
fix(orders): prevent double charge on retry
perf(reports): replace N+1 with a single join query
refactor(lessons): extract attendance calculation
docs(api): document idempotency key header
build(deps): bump spring boot to 3.4.1
```

Kırıcı değişiklik; etkisi açık olmadığı için kısa bir body ile:

```text
feat(api)!: return problem details for validation errors

Clients that parsed the old error envelope must switch to RFC 9457.
```

Ya da footer ile:

```text
refactor(events): rename LessonClosed payload fields

BREAKING CHANGE: lessonId is now id; consumers must update their mapping.
```

Kötü:

```text
❌ fixed stuff
❌ WIP
❌ Update OrderService.java
❌ feat: Added new feature for reports and also fixed the login bug and cleaned up some code.
```

## Versiyonu commit'lerden otomatik üret

Commit türleri versiyon artışlarına karşılık geldiği için versiyon ve changelog elle yazılmaz, üretilir. Tipik akış:

```mermaid
flowchart LR
  PR["Pull request"] -->|"commitlint başlığı kontrol eder"| MN["main branch"]
  MN --> RT["release-please / semantic-release:<br/>en büyük artış, changelog"]
  RT --> TG["tag vX.Y.Z"]
  TG --> D["vX.Y.Z image'ını build et ve deploy et"]
```

1. **Her commit mesajını CI'da kontrol et.** Bir commit linter'ı (örneğin conventional config ile commitlint), format uymuyorsa pull request'i kırar. Squash merge kullanılıyorsa commit mesajı pull request başlığıdır; bu yüzden başlık kontrol edilir.
2. **Main branch'te bir sonraki versiyonu hesapla.** Bir release aracı (örneğin release-please ya da semantic-release) son tag'den bu yana gelen commit'leri okur, en büyük artışı seçer, changelog'u günceller ve `vX.Y.Z` tag'ini oluşturur.
3. **O tag'i build et ve deploy et.** Image aynı versiyonla tag'lenir; böylece her ortamda çalışan şey bir commit'e kadar izlenebilir.

```yaml
# .github/workflows/release.yml
name: release
on:
  push:
    branches: [main]
permissions:
  contents: write
  pull-requests: write
jobs:
  release-please:
    runs-on: ubuntu-latest
    steps:
      - uses: googleapis/release-please-action@v4
        with:
          release-type: simple
```

```js
// commitlint.config.js
export default { extends: ['@commitlint/config-conventional'] };
```

Pre-release'ler (`2.0.0-rc.1`), bir MAJOR versiyonun son hale gelmeden önce uat'ta test edilmesi gerektiğinde bir release branch'inden ya da manuel bir workflow'dan çıkarılır. Build numarası ya da commit SHA'sı çekirdeğe değil `+build` ekine yazılır.

## İlgili dokümanlar

- [../api/rest/rest-api-design.tr.md](../api/rest/rest-api-design.tr.md): API versiyonlama ve bir HTTP sözleşmesi için neyin kırıcı olduğu
- [../backend/configuration-and-deployment.tr.md](../backend/configuration-and-deployment.tr.md): ortamlar, deploy'lar ve geriye uyumlu migration'lar
