# Monolith mi Microservice mi

[🇬🇧 English](architecture-style.md) | 🇹🇷 Türkçe

Bu doküman, bir backend sisteminin deploy edilebilir birimlere nasıl bölüneceğini kapsar. Kural her ölçekte aynıdır: **modular monolith ile başla**. Tek bir deploy edilebilir uygulama, içeride sınırları net modüllere bölünür. Bir modül ancak ihtiyaç kanıtlandığında ayrı bir servise ayrılır: bağımsız ölçeklenmesi gerekiyorsa, sahibi ayrı bir ekipse, kendi deploy temposu gerekiyorsa ya da farklı bir runtime istiyorsa. Microservice'ler kanıtlanmış ihtiyaçların sonucudur, başlangıç noktası değildir.

## Ölçeğe göre özet

| Ölçek | Seçim | Neden |
| --- | --- | --- |
| Küçük | Modular monolith | Tek süreç, tek veritabanı, tek deploy; teslim etmenin en hızlı yolu |
| Orta | Modular monolith | Tek ekip ağ sınırlarından bir şey kazanmaz; modül sınırları kodu temiz tutar |
| Büyük | Modular monolith ve sadece ihtiyacı kanıtlanan yerlerde ayrılmış servisler | Ayrı deploy sadece gerçekten gereken parçalara |

## Varsayılan seçim ve nedeni

- **Sadelik, yetmediği güne kadar kazanır.** Monolith'te tek build, tek deploy, tek log akışı, yerel fonksiyon çağrıları ve gerçek veritabanı transaction'ları vardır. Her servis ayrımı bunları ağ çağrıları, eventual consistency, dağıtık tracing ve sürüm uyumluluğuyla değiştirir.
- **Modüller seçeneği açık tutar.** Her modül kendi tablolarının sahibidir, küçük bir public arayüz (service veya facade) açar ve iç yapısını gizler. Diğer modüller onun tablolarını okumaz, iç sınıflarını çağırmaz. Bu sınırlarla bir modülü sonradan ayırmak yeniden yazım değil, mekanik bir iştir.
- **Sınırlar tahmin edilmez, öğrenilir.** Projenin başında alan tam anlaşılmamıştır. Monolith içindeki yanlış sınırın bedeli bir refactor'dür; servisler arasındaki yanlış sınırın bedeli ise deploy'lar ve veritabanları arasında koordineli bir taşımadır.
- **Operasyon küçük kalır.** Tek uygulama varsayılan deploy modeline uyar: Docker Compose, istenirse Dokploy ile yönetilir (bkz. [Deploy](deployment.tr.md)). Çok sayıda servis, ekibin ihtiyaç duymayabileceği bir orkestrasyona iter.

Bkz. [REST API tasarımı](../../api/rest/rest-api-design.tr.md): bölüm 14 versiyonlama ve modular monolith'i, bölüm 11 modüller ve servisler arası güvenilir iletişim için outbox/inbox'ı anlatır.

## Seçenekler

### Modular monolith (varsayılan)

- **Ne zaman:** her zaman, başlangıç noktası olarak.
- **Nasıl:** her iş yeteneği için bir modül (orders, billing, catalog, identity); her biri kendi şemasının veya tablo önekinin sahibidir; modüller public arayüzler veya süreç içi event'lerle konuşur; modüller arası yan etkiler transactional outbox üzerinden gider, böylece ileride yapılacak bir ayrım davranışı değiştirmez.
- **Ödünleşimler:** bütün uygulama birlikte deploy edilir; ağır bir modül diğerlerinin kaynağını tüketir; sınırlar disiplin ister (review kuralları veya mimari testler), yoksa aşınır.
- **İşletme maliyeti:** bir uygulama container'ı ve veritabanı. En düşük operasyon maliyeti.
- **Klasör yapısı:** bkz. [Proje Yapısı](../project-structure.tr.md).

### Monolith ve ayrılmış servisler

- **Ne zaman:** aşağıdaki dört sinyalden biri veya birkaçı belirli bir modül için kanıtlandığında.
- **Nasıl:** sadece o modül ayrılır; kendi veritabanını korur, bir API ve messaging üzerinden iletişim kurar (bkz. [Messaging](messaging.tr.md)); geri kalan her şey monolith'te kalır.
- **Ödünleşimler:** dağıtık hata senaryoları, veri tekrarı, monolith ile servis arasında sözleşme versiyonlama.
- **İşletme maliyeti:** her ayrım için kendi pipeline'ı, izlemesi ve nöbet sahipliği olan bir deploy birimi daha.

### İlk günden microservice (kullanılmaz)

- Seçilmez. Çok sayıda servisle başlamak; deploy'ları, repoları, sözleşmeleri ve hata senaryolarını alan veya yük bunu haklı çıkarmadan çoğaltır.

## Örnek senaryolar

Bunlar kararları açıklayan örnek senaryolardır, gerçek projeler değildir.

- **Senaryo: iç onay akışı.** Küçük, iki geliştirici, tek sunucu. **Seçim:** `requests`, `approvals`, `notifications` modülleri olan modular monolith. **Neden:** hiçbir şeyin ayrı ölçeklenmesi veya ayrı deploy edilmesi gerekmiyor.
- **Senaryo: faturalama ve raporlaması olan B2B SaaS.** Orta, tek ekip. **Seçim:** modular monolith; ağır raporlar içeride background job olarak çalışır. **Neden:** tek ekip, tek deploy temposu; background job'lar yükü servise gerek kalmadan çözer.
- **Senaryo: görsel işlemenin API'yi yavaşlattığı marketplace.** Orta-büyük. **Seçim:** sadece görsel işleme, bir queue'dan beslenen worker servisine ayrılır. **Neden:** farklı ölçekleme ve runtime ihtiyacı kanıtlanmış; geri kalan monolith'te kalır.
- **Senaryo: ödeme ekibi ayrı olan platform.** Büyük, birden fazla ekip, ödemeler daha sıkı bir release süreci istiyor. **Seçim:** ödemeler o ekibin sahip olduğu bir servis olarak ayrılır; diğer modüller birlikte kalır. **Neden:** ayrı ekip ve ayrı deploy temposu kanıtlanmış.

## Bir sonraki seviyeye ne zaman geçilir

Bir modül, sadece aşağıdakilerden en az biri tahmin değil kanıt olduğunda servise ayrılır:

- **Bağımsız ölçekleme:** modülün yük profili diğerlerinden açıkça farklıdır (CPU ağırlıklı işleme, trafik sıçramaları) ve ölçümler, onun için bütün monolith'i ölçeklemenin israf olduğunu gösterir.
- **Ayrı ekip:** bir ekip modülün baştan sona sahibidir ve ortak release'ler onu veya başka bir ekibi düzenli olarak bekletir.
- **Ayrı deploy temposu:** modülün diğerlerinden çok daha sık ya da daha sıkı kontrollerle (uyumluluk, ödeme) release edilmesi gerekir.
- **Farklı runtime ihtiyacı:** modül başka bir dil, framework veya kaynak profili ister (örneğin bir Java uygulamasının yanında Python ML modeli veya Go worker'ı).

Geçiş yolu: önce modülün monolith içinde temiz izole olduğundan emin olunur (kendi tabloları, dışarıdan okuma yok, sadece public arayüz). Hâlâ tek süreçteyken süreç içi çağrılar bir API client'ı ve outbox tabanlı event'lerle değiştirilir. Sonra modülün kodu ve tabloları yeni bir deploy birimine taşınır, trafik oraya yönlendirilir ve eski kod silinir. Her seferinde tek modül ayrılır.

## Anti-pattern'ler

- "Nasılsa ölçekleneceğiz" diye microservice'lerle başlamak.
- İş yeteneği yerine teknik katmana göre bölmek (bir "API servisi", bir "veritabanı servisi").
- Birden fazla servisin tek bir veritabanını paylaşıp birbirinin tablolarını okuması.
- "Dağıtık monolith": her zaman birlikte deploy edilmek zorunda olan servisler.
- Monolith içindeki modüllerin birbirinin tablolarını doğrudan sorgulaması; bu, ileride ayrımı imkânsız kılar.
- Tek bir kullanıcı isteği için birçok servis boyunca senkron çağrı zincirleri.
- Sınırı monolith içinde oturmadan bir servisi ayırmak.
