# Deployment

[🇬🇧 English](deployment.md) | 🇹🇷 Türkçe

Bu doküman, uygulamaların nasıl paketlendiğini, deploy edildiğini ve çalıştırıldığını anlatır. **Docker Compose her ölçekte varsayılandır.** Üzerine **Dokploy**, yani VPS üzerinde self-hosted bir PaaS, çok yardımcı olur: git tabanlı deploy, domain ve TLS, veritabanları ve yedekler tek panelden yönetilir. **Kubernetes varsayılan değildir.** Frontend container'ının kendisi için [../../frontend/react/docker-nginx-deployment.tr.md](../../frontend/react/docker-nginx-deployment.tr.md) dokümanına bakın.

## Ölçeğe göre özet

| Ölçek | Seçim | Neden (tek satır) |
| --- | --- | --- |
| Küçük | Tek VPS'te Docker Compose, Dokploy ile yönetilir | Tek dosya tüm sistemi tanımlar; Dokploy deploy, TLS ve yedeği ek iş olmadan ekler. |
| Orta | Dokploy ile Docker Compose; gerektiğinde veritabanı veya ağır servisler için ayrı sunucular | Aynı araçlar, daha çok sunucu; öğrenilecek yeni bir platform yok. |
| Büyük | Birden çok sunucuda Dokploy ile Docker Compose | Servisler ayrı deploy edilir, yine aynı Compose tabanlı modelle. |

## Varsayılan seçim ve nedeni

Her servis bir container'da çalışır. Sistemin tamamı (uygulama, veritabanı, Redis, identity provider, reverse proxy) kodla birlikte versiyonlanan bir `compose.yaml` dosyasında tanımlanır. Bu şunları sağlar:

- **Her ortam için tek tanım:** aynı dosya (ortama özel environment variable'larla) laptop'ta, staging'de ve production'da çalışır.
- **Basit operasyon:** çoğu sistem için `docker compose up -d`, loglar, restart'lar ve health check'ler yeterlidir.
- **Düşük maliyet:** tek bir VPS, küçük veya orta ölçekli bir ürünün tamamını çalıştırabilir.

Compose'u sunucularda işletmek için **Dokploy** kullanılır. Kendi VPS'inize kurulan açık kaynak, self-hosted bir PaaS'tır ve şunları sağlar:

- Git tabanlı deploy (bir branch'e push edilir, uygulama build edilip deploy edilir) ve webhook'lar.
- Dahili reverse proxy'si (Traefik) üzerinden otomatik TLS sertifikalı domain'ler.
- Tek tıkla veritabanları (PostgreSQL, Redis ve diğerleri) ve S3 uyumlu storage'a zamanlanmış yedekler.
- Docker Compose deploy'ları, environment variable'lar ve secret'lar tek panelden.
- Tek bir Dokploy kurulumundan yönetilen birden çok sunucu.

**Neden Kubernetes değil:** çoğu projede olmayan problemleri (çok sayıda node'a scheduling, büyük ölçekte kendini onarma, bir cluster'ı paylaşan çok sayıda ekip) çözer ve ciddi operasyon bilgisi ve zaman ister. Compose üzerinde bir modular monolith (bkz. [architecture-style.tr.md](architecture-style.tr.md)) küçük, orta ve büyük ölçekteki ihtiyaçların çoğunu karşılar.

## Seçenekler

### Docker Compose (yalın)

- **Ne zaman seçilir:** her zaman, sistemin tanımı olarak. Tek sunucu ve SSH'a alışkın bir ekip için doğrudan `docker compose` ile (panel olmadan) çalıştırmak da uygundur.
- **Yettiğini gösteren sinyaller:** sistem bir veya birkaç sunucuya sığıyor; deploy en fazla günde birkaç kez yapılıyor; deploy sırasındaki kısa restart'lar kabul edilebilir veya health check'lerle yönetiliyor.
- **Trade-off'lar:** sunucular arasında hazır rolling deploy yoktur; deploy script'ini, TLS kurulumunu ve yedekleme işlerini kendiniz yazarsınız.
- **Çalıştırma maliyeti:** sadece sunucu. Platformun tamamı Docker ve Compose'dur.

### Dokploy (VPS üzerinde self-hosted PaaS)

- **Ne zaman seçilir:** Compose'u sunucularda işletmenin varsayılan yolu olarak, her ölçekte.
- **Sinyaller:** script yazmadan git push ile deploy, TLS ve veritabanı yedeği isteniyor; birkaç uygulama veya ortam aynı sunucuyu paylaşıyor; uzman olmayanların da deploy yapması gerekiyor.
- **Trade-off'lar:** güncel tutulacak ve yedeklenecek (kendi konfigürasyonu) bir bileşen daha. Panel sizin sunucunuzda çalışır ve korunmalıdır (güçlü kimlik bilgileri, kısıtlı erişim). Çoklu sunucu ve ölçekleme özellikleri, Kubernetes'ten daha basit ve daha az yetenekli olan Docker Swarm üzerine kuruludur.
- **Çalıştırma maliyeti:** panel ve proxy'si için az miktarda sunucu kaynağı; self-hosted kullanımda lisans maliyeti yok.

### Kubernetes (varsayılan değil)

- **Ne zaman seçilir:** sadece bir kurum Kubernetes'i zaten çalıştırıyor ve işletiyorsa veya müşteri bunu zorunlu tutuyorsa. Yeni bir proje için varsayılan olarak seçilmez.
- **Sinyaller:** ayrı bir platform ekibi var; çok sayıda servis çok sayıda node'a otomatik ölçeklenmeli; mevcut altyapı zaten bir cluster.
- **Trade-off'lar:** güçlüdür ama karmaşıktır: manifest'ler veya Helm chart'ları, ingress, sertifikalar, storage class'lar, upgrade'ler. Managed bir servis bu işi azaltır ama ortadan kaldırmaz.
- **Çalıştırma maliyeti:** insan ve zaman olarak yüksek; managed bir control plane'in ayrıca parasal maliyeti vardır.

## Örnek senaryolar

Bunlar örnek senaryolardır, gerçek projeler değildir.

- **Senaryo:** küçük bir ekip için dahili araç. **Ölçek:** Küçük. **Kısıtlar:** ucuz VPS, tek geliştirici. **Seçim:** Dokploy üzerinden tek VPS'te Docker Compose, veritabanı yedekleri S3 uyumlu storage'a. **Neden:** operasyon işi olmadan git push ile deploy ve TLS.
- **Senaryo:** bir API, bir React SPA ve PostgreSQL'den oluşan SaaS. **Ölçek:** Orta. **Kısıtlar:** tek ekip, staging ve production. **Seçim:** iki ortamlı Dokploy; yük arttığında veritabanı kendi sunucusuna. **Neden:** her yerde aynı Compose dosyaları, ayrım sadece ölçümle gerektiği yerde.
- **Senaryo:** kendi kaynaklarına ihtiyaç duyan ağır bir raporlama modülü olan ürün. **Ölçek:** Büyük. **Kısıtlar:** birkaç ekip, modül kendi temposunda deploy ediliyor. **Seçim:** modül ayrı bir servis olarak çıkarılır, aynı Dokploy kurulumu üzerinden ayrı bir sunucuda kendi Compose uygulaması olarak deploy edilir. **Neden:** yeni bir platform olmadan bağımsız deploy ve ölçekleme.
- **Senaryo:** altyapısı zaten managed bir Kubernetes cluster'ı olan bir müşteri. **Ölçek:** Büyük. **Kısıtlar:** müşteri politikası. **Seçim:** aynı container image'larıyla Kubernetes. **Neden:** müşterinin mevcut platformu belirler; Compose için build edilen image'lar değişmeden çalışır.

## Bir sonraki seviyeye ne zaman geçilir

Şu durumlarda tek sunucudan birden çok sunucuya geçilir:

- Uygulama optimize edildikten sonra da sunucuda CPU, bellek veya disk I/O sürekli yüksek kalıyor (örneğin düzenli olarak yaklaşık %70–80'in üstünde).
- Veritabanı ve uygulama kaynaklar için yarışıyor; önce veritabanı kendi sunucusuna taşınır.
- Bir modül bağımsız ölçeklenmeye veya kendi deploy temposuna ihtiyaç duyuyor (bkz. [architecture-style.tr.md](architecture-style.tr.md)).
- Deploy sırasındaki kesinti veya tek sunucu arızası artık kabul edilemez.

Geçiş yolu:

1. Her şey Compose dosyalarında kalır; dosyalar servis veya sunucu bazında bölünür.
2. Dokploy'a sunucular eklenir ve önce veritabanı (veya ağır servis) taşınır.
3. Her servise health check konur ve stateless servisler proxy arkasında birden çok replika ile çalıştırılır.
4. Yedekleme ve izleme her sunucuyu kapsayacak şekilde genişletilir.

Kubernetes otomatik bir sonraki adım değildir; sadece yukarıdaki seçeneğinde yazan koşullarda düşünülür.

## Anti-pattern'ler

- Container çalıştırmak yerine runtime'ları ve servisleri sunucuya elle kurmak.
- Environment variable'lı tek bir Compose tanımı yerine geliştirme ve production için farklı kurulumlar.
- Secret'ları `compose.yaml`'a veya image'lara commit etmek; yerleri environment variable'lar veya panelin secret store'udur.
- Volume'u veya test edilmiş yedeği olmayan veritabanı container'ları.
- Yeni bir proje için "ölçeğe hazır olmak için" Kubernetes seçmek.
- Production'da `latest` image tag'ini kullanmak; deploy'lar tekrarlanabilir olmalıdır.
- Veritabanı, Redis veya Dokploy paneli port'larını kısıtsız internete açmak.
- Sunucuya SSH ile girip anlık komutlar çalıştırarak deploy etmek.
