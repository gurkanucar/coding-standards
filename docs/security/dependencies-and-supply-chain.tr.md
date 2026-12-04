# Bağımlılıklar ve Tedarik Zinciri

[🇬🇧 English](dependencies-and-supply-chain.md) | 🇹🇷 Türkçe

Production'da çalışan kodun büyük kısmını başkaları yazdı: npm ve pnpm paketleri, Go modülleri, Maven ve Gradle artifact'leri, pub paketleri, GitHub Actions ve Docker base image'ları. Hepsi kendi kodumuzla aynı yetkiyle çalışır; bir kısmı da kurulum sırasında veya CI'da, yani secret'ların olduğu yerde çalışır. Bu doküman, gerçek projelerin en sık yaptığı tedarik zinciri hatalarını ve bunların code review'da ve CI'da nasıl yakalanacağını anlatır. Kullandığımız her stack için geçerlidir: TypeScript (npm/pnpm), Go modülleri, Java (Maven/Gradle) ve Flutter (pub).

## Hızlı kontrol listesi

- [ ] Lockfile commit'lenir ve CI, paket yöneticisinin frozen/locked moduyla kurulum yapar.
- [ ] Bağımlılıkların install script'leri varsayılan olarak engellenir; sadece incelenmiş paketlere izin verilir.
- [ ] Her yeni bağımlılık eklenmeden önce kontrol edilir (isim, repository, maintainer'lar, aktivite).
- [ ] Dependabot veya Renovate, Actions ve Docker dahil her ekosistem için düzenli güncelleme PR'ı açar.
- [ ] Audit CI'da çalışır; bulgular değerlendirilir ve her istisnanın bir gerekçesi ve bitiş tarihi olur.
- [ ] Üçüncü taraf GitHub Actions tam commit SHA'sına sabitlenir ve `GITHUB_TOKEN` yetkileri minimumdur.
- [ ] `pull_request_target`, pull request'teki kodu asla checkout etmez ve çalıştırmaz.
- [ ] Base image'lar güvenilir yayıncılardan gelir, sabitlenir (tag + digest) ve taranır.
- [ ] Kopyalanan snippet'ler (blog, Stack Overflow, AI çıktısı) diğer kodlar gibi incelenir.
- [ ] Deprecated ve terk edilmiş paketler "çalışıyor" diye tutulmaz, değiştirilir.

## 1. Lockfile yok veya CI onu yok sayıyor

**Hata:** Lockfile `.gitignore`'da ya da CI, lockfile'ı yeniden yazabilen düz bir `npm install` / `pnpm install` çalıştırıyor; yani her build versiyonları yeniden çözümlüyor.

**Neden tehlikeli:** Kilitli ve hash'li bir bağımlılık ağacı yoksa build, registry o gün ne veriyorsa onu alır. Bir maintainer hesabı ele geçirilip zararlı bir patch sürümü yayımlanırsa kilitsiz her build onu otomatik kurar; deploy secret'larına sahip CI job'ları da dahil. Build'ler tekrarlanabilir olmaktan çıkar: test ettiğiniz image ile yayına aldığınız image aynı değildir.

```yaml
# ❌ .github/workflows/ci.yml: lockfile may be ignored or rewritten
- run: npm install
- run: pnpm install --no-frozen-lockfile
```

```yaml
# ✅ install exactly what the committed lockfile says, fail if it is out of date
- run: npm ci
- run: pnpm install --frozen-lockfile
```

Her ekosistem için aynı kural:

| Ekosistem | Commit'lenen | Kilitli kurulum / doğrulama |
| --- | --- | --- |
| npm | `package-lock.json` | `npm ci` |
| pnpm | `pnpm-lock.yaml` | `pnpm install --frozen-lockfile` (CI algılandığında varsayılan) |
| Go | `go.mod` + `go.sum` | `go mod download` + `go mod verify`; CI'da asla `GOFLAGS=-mod=mod`, `GONOSUMDB` veya `GOSUMDB=off` kullanılmaz |
| Maven | Kesin versiyonlu `pom.xml` | Versiyon aralığı yok, release'lerde `SNAPSHOT` yok; `maven-enforcer-plugin` ile zorlanır |
| Gradle | `gradle.lockfile` + `gradle/verification-metadata.xml` | Dependency locking (`--write-locks`) ve dependency verification (`--write-verification-metadata sha256`) |
| pub (Flutter uygulaması) | `pubspec.lock` | `flutter pub get --enforce-lockfile` |

**Nasıl yakalanır:** Lockfile eksik veya güncel değilse CI fail olmalıdır. Sadece `package.json`, `go.mod` veya `pubspec.yaml` değiştirip ilgili lockfile değişikliğini içermeyen PR'lar incelenir.

## 2. Bağımlılıkların install script'lerini kontrolsüz çalıştırmak

**Hata:** Ağaçtaki herhangi bir paket, her geliştirici makinesinde ve CI runner'ında `preinstall` / `install` / `postinstall` script'i çalıştırabiliyor.

**Neden tehlikeli:** Install script'leri zararlı paketlerin en sık kullandığı yoldur: sizin kodunuzdan önce çalışırlar; dosya sistemine, environment variable'lara (`NPM_TOKEN`, cloud anahtarları) ve ağa erişirler. Tek bir ele geçirilmiş dolaylı (transitive) bağımlılık yeterlidir.

pnpm (v10 ve sonrası), onaylanmadıkça bağımlılıkların build script'lerini çalıştırmaz. Bu repo `pnpm-workspace.yaml` içinde sadece `esbuild`'e izin verir:

```yaml
# ❌ pnpm-workspace.yaml: approving everything brings back the old behaviour
dangerouslyAllowAllBuilds: true
```

```yaml
# ✅ pnpm-workspace.yaml: explicit allow-list, reviewed in PRs
allowBuilds:
  esbuild: true
strictDepBuilds: true  # fail the install when an unreviewed package wants to run a build script
```

Eski pnpm versiyonları aynı amaçla `onlyBuiltDependencies: [esbuild]` kullanır; `pnpm approve-builds` listeyi etkileşimli olarak günceller. npm'de `.npmrc` içine `ignore-scripts=true` yazılır ve gereken birkaç script açıkça çalıştırılır. Go modülleri, Maven ve pub'da install hook'u yoktur; ama Gradle ve Maven plugin'leri ve Flutter build adımları build sırasında kod çalıştırır, bu yüzden yeni plugin'ler de aynı incelemeden geçer.

**Nasıl yakalanır:** `allowBuilds` / `onlyBuiltDependencies` değişikliği güvenlik açısından önemli bir diff olarak ele alınır ve paketin neden native build'e ihtiyaç duyduğu sorulur.

## 3. Bilinmeyen veya typosquatting paketleri eklemek

**Hata:** Bir paket, arama sonucunda, bir blog yazısında veya AI önerisinde adı doğru göründüğü için, yayıncısı kontrol edilmeden ekleniyor.

**Neden tehlikeli:** Saldırganlar popüler paketlerden tek harf farklı isimlerle ya da AI asistanlarının uydurmaya yatkın olduğu isimlerle paket yayımlar. Bilinen bir npm örneği `crossenv`'dir: `cross-env`'in typosquat'ıydı ve kurulduğu makinenin environment variable'larını saldırgana gönderiyordu. Aynı yöntem Go modül yollarında (benzer isimli bir GitHub kullanıcısı), Maven group ID'lerinde ve pub paketlerinde de işler.

```jsonc
// ❌ package.json: lookalike name, nobody checked the publisher
"devDependencies": { "crossenv": "^1.0.0" }
```

```jsonc
// ✅ the real package, verified on the registry page and its source repository
"devDependencies": { "cross-env": "^7.0.3" }
```

Bağımlılık eklemeden önce kontrol edin: tam isim, bağlı kaynak repository, maintainer'ların kim olduğu, paketin ne zamandır var olduğu, son aktivite ve işi standart kütüphanenin veya mevcut bir bağımlılığın zaten yapıp yapmadığı. pnpm'in `minimumReleaseAge` ayarı (Renovate'te de aynı seçenek var) birkaç dakika önce yayımlanmış versiyonları reddeder; bu da topluluğa ele geçirilmiş bir sürümü fark etmesi için zaman tanır.

**Nasıl yakalanır:** Her yeni doğrudan bağımlılık için PR açıklamasında tek satırlık bir gerekçe istenir. Reviewer sadece diff'e değil, registry sayfasına da (npmjs.com, pkg.go.dev, central.sonatype.com, pub.dev) bakar.

## 4. Bağımlılıkları hiç güncellememek

**Hata:** Bağımlılıklar sadece bir şey bozulduğunda güncelleniyor; Dependabot veya Renovate yok.

**Neden tehlikeli:** Bilinen açıklar birikir ve güncelleme mesafesi büyür; sonunda bir güvenlik düzeltmesi kimsenin vakit ayıramadığı bir major versiyon atlaması gerektirir. Aktif olarak istismar edilen bir açık duyurulduğunda hızlı yama yapılamaz, çünkü önünde on tane kırıcı güncelleme bekler.

```yaml
# ✅ .github/dependabot.yml: one block per ecosystem, grouped to keep PR noise low
version: 2
updates:
  - package-ecosystem: npm        # also covers pnpm
    directory: /
    schedule:
      interval: weekly
    groups:
      minor-and-patch:
        update-types: [minor, patch]
  - package-ecosystem: gomod
    directory: /
    schedule:
      interval: weekly
  - package-ecosystem: gradle     # or maven
    directory: /
    schedule:
      interval: weekly
  - package-ecosystem: pub
    directory: /
    schedule:
      interval: weekly
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
  - package-ecosystem: docker
    directory: /
    schedule:
      interval: weekly
```

Daha fazla kontrol gerektiğinde (testleri geçen patch güncellemelerinin otomatik merge'ü, zamanlama, `minimumReleaseAge`) Renovate iyi bir alternatiftir. İkisinden biri olur; hiçbirinin olmaması olmaz.

**Nasıl yakalanır:** Repo'da `.github/dependabot.yml` veya bir Renovate config'i olduğu kontrol edilir. Birkaç haftadan eski güncelleme PR'ları sürecin işlemediğini gösterir.

## 5. Audit sonuçlarını yok saymak veya audit gürültüsünde boğulmak

**Hata:** Ya kimse audit çalıştırmıyor ya da audit job'u alakasız bulgular yüzünden o kadar sık fail oluyor ki `continue-on-error` yapılıp unutuluyor.

**Neden tehlikeli:** İkisi de aynı yere çıkar: gerçek ve erişilebilir bir açık, yüz tane sadece dev ortamını ilgilendiren bulgunun arasında kaybolup production'da kalır.

Her bulgu üç soruyla değerlendirilir: Paket production ağacında mı, yoksa sadece dev/build araçlarında mı? Açıklı fonksiyon bizim kodumuzdan erişilebilir mi? Düzeltilmiş bir versiyon var mı? Önce production'da erişilebilir olanlar düzeltilir; geri kalanlar sonsuza kadar susturulmak yerine gerekçe ve bitiş tarihiyle kayda geçirilir.

```yaml
# ❌ audit runs, fails, and nobody looks
- run: pnpm audit
  continue-on-error: true
```

```yaml
# ✅ fail on serious production findings; use reachability-aware tools where they exist
- run: pnpm audit --prod --audit-level high
- run: govulncheck ./...          # Go: reports only vulnerabilities your code actually calls
- run: osv-scanner scan source -r .  # lockfiles of npm, pnpm, Go, Maven, Gradle and pub
```

```toml
# ✅ osv-scanner.toml: an accepted risk is written down and expires
[[IgnoredVulns]]
id = "GHSA-xxxx-xxxx-xxxx"
ignoreUntil = 2027-03-01
reason = "Only used by the build-time image optimizer; not reachable at runtime"
```

Java için bağımlılık ağacını OWASP Dependency-Check (Maven ve Gradle plugin'leri) veya `osv-scanner` tarar; container image'lar için Trivy (`trivy image`) kullanılır.

**Nasıl yakalanır:** Audit job'larında `continue-on-error` olmaz. Her ignore kaydının bir gerekçesi ve bitiş tarihi vardır ve review'dan geçer.

## 6. GitHub Actions'ın değişebilen tag'lere sabitlenmesi ve geniş token yetkileri

**Hata:** Üçüncü taraf action'lar bir tag (`@v1`) veya branch (`@main`) ile çağrılıyor ve workflow varsayılan ya da `write-all` `GITHUB_TOKEN` yetkileriyle çalışıyor.

**Neden tehlikeli:** Bir tag her an başka bir commit'e taşınabilir. Action'ın repository'si ele geçirilirse saldırgan tag'i taşır ve bir sonraki çalıştırmanız onun kodunu sizin secret'larınızla ve repo'ya push yapabilen ya da paket yayımlayabilen bir token'la çalıştırır.

```yaml
# ❌ mutable reference and a token that can write everywhere
permissions: write-all
steps:
  - uses: some-org/setup-tool@v1
```

```yaml
# ✅ least privilege at the top, more only on the job that needs it
permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          persist-credentials: false   # do not leave the token in .git/config
      - uses: some-org/setup-tool@<full-40-char-commit-sha>  # v1.4.2
```

Üçüncü taraf action'lar tam commit SHA'sına sabitlenir ve versiyon yorum satırında tutulur; Dependabot ve Renovate ikisini birlikte günceller. GitHub'ın kendi action'ları (`actions/*`) daha düşük risklidir ama aynı kural daha güvenli varsayılandır. Repo ayarlarında varsayılan workflow yetkisi read-only yapılır.

**Nasıl yakalanır:** CI'da `zizmor` veya `actionlint` çalıştırılır. Review'da SHA'sız her `uses:` ve her `write` yetkisi için gerekçe istenir.

## 7. `pull_request_target` ile güvenilmeyen kod çalıştırmak

**Hata:** `pull_request_target` ile tetiklenen bir workflow, pull request'in head'ini checkout ediyor ve install, build veya test script'lerini çalıştırıyor.

**Neden tehlikeli:** `pull_request_target`, fork'tan gelen PR'lar için bile base repository'nin bağlamında, secret'larla ve yazma yetkili bir token'la çalışır. PR kodunu checkout edip çalıştırmak, PR açan herhangi bir dışarıdaki kişiye bu secret'larla kod çalıştırma imkânı verir.

```yaml
# ❌ fork code runs with repository secrets
on: pull_request_target
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          ref: ${{ github.event.pull_request.head.sha }}
      - run: pnpm install && pnpm test
```

```yaml
# ✅ build and test untrusted code with pull_request: no secrets, read-only token for forks
on: pull_request
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - run: pnpm install --frozen-lockfile && pnpm test
```

`pull_request_target` sadece PR koduna hiç dokunmayan işler (label ekleme, yorum yazma) için kullanılır. Ayrıca `${{ github.event.pull_request.title }}` gibi PR'ın kontrol ettiği değerler doğrudan `run:` içine yazılmaz; `env:` üzerinden geçirilir.

**Nasıl yakalanır:** Workflow'larda `pull_request_target` ve `workflow_run` aranır; `zizmor` hem bunu hem de template injection'ı işaretler.

## 8. Sabitlenmemiş, doğrulanmamış base image'lar

**Hata:** Dockerfile'lar `latest`, rastgele bir topluluk image'ı veya hiç yeniden build edilmeyen bir image kullanıyor.

**Neden tehlikeli:** `latest` siz farkına varmadan değişir; build'ler tekrarlanabilir olmaz ve bozuk ya da ele geçirilmiş bir upstream image doğrudan production'a gider. Bilinmeyen yayıncılar image'ın içine her şeyi koyabilir. Hiç yeniden build edilmeyen image'lar bilinen açıkları olan eski OS paketlerini taşır.

```dockerfile
# ❌ moving tag, unknown publisher
FROM node:latest
FROM someuser/node-with-tools
```

```dockerfile
# ✅ official image, explicit version, pinned digest (Dependabot/Renovate update it)
FROM node:22-alpine@sha256:<digest> AS build
# ...
FROM gcr.io/distroless/nodejs22-debian12@sha256:<digest>
```

Docker Official Images, doğrulanmış yayıncılar veya distroless image'lar tercih edilir; derleyiciler ve paket yöneticileri yayına çıkmasın diye multi-stage build kullanılır. Image'lar düzenli olarak yeniden build edilir ve Trivy ile taranır. Container'ları güvenli çalıştırmak için [Altyapı ve Deployment](infrastructure-and-deployment.tr.md) dokümanına bakın.

**Nasıl yakalanır:** `FROM ... :latest` veya digest'siz image'larda CI fail edilir; build edilen her image'da `trivy image` çalıştırılır.

## 9. Kod ve snippet'leri incelemeden kopyalamak

**Hata:** Bir blogdan, Stack Overflow'dan, bir gist'ten veya AI asistanından gelen kod olduğu gibi yapıştırılıyor; kapatılmış TLS kontrolleri, zayıf kriptografi veya gerçek gibi görünen bir anahtar dahil.

**Neden tehlikeli:** Snippet'ler güvenli olmak için değil, "çalışsın" diye yazılır. Sık görülen örnekler: kapatılmış sertifika doğrulaması, token üretmek için `math/rand`, string birleştirerek kurulan SQL ve koda gömülü kimlik bilgileri. Merge edildikten sonra snippet, review'dan geçmiş ekip kodu gibi görünür.

```go
// ❌ copied to "fix" a certificate error: accepts any server, MITM becomes trivial
client := &http.Client{Transport: &http.Transport{
	TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
}}
```

```go
// ✅ default verification; fix the real problem (missing CA, wrong hostname) instead
client := &http.Client{Timeout: 10 * time.Second}
```

**Nasıl yakalanır:** Statik analiz (`gosec`, Semgrep, Find Security Bugs ile SpotBugs, ESLint güvenlik kuralları) bu kalıpların çoğunu işaretler; `gitleaks` yapıştırılmış secret'ları yakalar ([Secret'lar ve Yapılandırma](secrets-and-configuration.tr.md) dokümanına bakın). Önemsiz olmayan kopyalanmış kodun kaynağı bir yorum satırında belirtilir; böylece lisansı ve kökeni kontrol edilebilir.

## 10. Terk edilmiş paketlere bağımlı kalmak

**Hata:** Deprecated, arşivlenmiş veya yıllardır bakımı yapılmayan bir paket hâlâ çalıştığı için ağaçta duruyor.

**Neden tehlikeli:** Bir açık bulunduğunda düzeltmeyi yayımlayacak kimse yoktur; terk edilmiş paket isimleri veya maintainer hesapları ele geçirilebilir. Sonunda bir olay (incident) sırasında baskı altında fork'lamak zorunda kalırsınız.

```jsonc
// ❌ "request" has been deprecated for years
"dependencies": { "request": "^2.88.2" }
```

```ts
// ✅ use the platform: Node 18+ ships fetch
const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
```

Takip edilecek sinyaller: kurulumdaki deprecation uyarıları, `pnpm outdated`, `go list -m -u all` (deprecated modülleri gösterir), `dart pub outdated` (discontinued paketleri gösterir), arşivlenmiş bir repository ve düşük bir OpenSSF Scorecard puanı. Standart kütüphane veya bakımı iyi yapılan bir alternatif tercih edilir.

**Nasıl yakalanır:** CI çıktısındaki deprecation uyarıları incelenir; üç ayda bir, son birkaç yılda hiç release çıkmamış doğrudan bağımlılıklar listelenir ve her biri için değiştirme, fork'lama veya kabul etme kararı verilir.

## Kaynaklar

- [OWASP Top 10: A06:2021 Vulnerable and Outdated Components](https://owasp.org/Top10/A06_2021-Vulnerable_and_Outdated_Components/)
- [OWASP Vulnerable Dependency Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Vulnerable_Dependency_Management_Cheat_Sheet.html)
- [OWASP NPM Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/NPM_Security_Cheat_Sheet.html)
- [OWASP CI/CD Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/CI_CD_Security_Cheat_Sheet.html)
- [GitHub Docs: Security hardening for GitHub Actions](https://docs.github.com/en/actions/security-guides/security-hardening-for-github-actions)
- [GitHub Docs: Dependabot](https://docs.github.com/en/code-security/dependabot)
- [pnpm settings](https://pnpm.io/settings)
- [Go: Module authentication](https://go.dev/ref/mod#authenticating) ve [Go vulnerability management](https://go.dev/doc/security/vuln/)
- [Gradle: Dependency verification](https://docs.gradle.org/current/userguide/dependency_verification.html)
- [Dart: pub get](https://dart.dev/tools/pub/cmd/pub-get)
- [OSV-Scanner](https://google.github.io/osv-scanner/)
- [OpenSSF Scorecard](https://scorecard.dev/)
