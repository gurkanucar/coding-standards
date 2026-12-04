# Mobil

[🇬🇧 English](mobile.md) | 🇹🇷 Türkçe

Bu doküman, bir uygulamanın telefona nasıl ulaştırılacağını kapsar. Belirleyici soru, uygulamanın App Store ve Google Play'de yayımlanıp yayımlanmayacağıdır. Yayımlanmayacaksa ve az sayıda kişi kullanacaksa (örneğin 1–2 kişi ya da bir iç araç), **telefona kurulabilen responsive bir web uygulaması (PWA)** olarak yazılır: store yok, inceleme yok, ayrı kod tabanı yok. Diğer her durumda **Flutter** ile yazılır. React Native varsayılan stack'in parçası değildir: sahibinin hem React Native hem de Expo merkezli iş akışıyla ilgili deneyimi sınırlıdır.

## Ölçeğe göre özet

| Ölçek | Seçim | Neden |
| --- | --- | --- |
| Küçük | Yayımlanmayacak ve az kullanıcı varsa PWA; aksi halde Flutter | PWA web uygulamasını yeniden kullanır ve store'u atlar; store gerekiyorsa Flutter |
| Orta | Flutter | Store varlığı, native cihaz özellikleri, iOS ve Android için tek kod tabanı |
| Büyük | Flutter | Aynı kod tabanı daha çok özelliğe ve ekibe ölçeklenir; native modül sadece gerektiğinde |

## Varsayılan seçim ve nedeni

- **Yayımlanmayan, az kullanıcılı durum için PWA.** Bir veya iki kişilik bir iç araç; geliştirici hesaplarını, store incelemelerini, imzalamayı ve release pipeline'larını haklı çıkarmaz. Web app manifest'i ve service worker'ı olan responsive bir React + Vite uygulaması (bkz. [Frontend](frontend.tr.md)) ana ekrana eklenebilir, tam ekran açılır ve her deploy'da güncellenir.
- **Geri kalan her şey için Flutter.** Tek bir Dart kod tabanından tutarlı arayüzlü, performanslı iOS ve Android uygulamaları çıkar; kamera, Bluetooth, bildirim, biyometri ve güvenli depolama için olgun bir paket ekosistemi vardır. Ekibin bu konuda deneyimi ve standartları vardır: bkz. [Flutter standartları](../../mobile/flutter/README.tr.md).
- **Varsayılan olarak React Native değil.** Yetenekli bir framework'tür, ama React Native ve Expo merkezli iş akışıyla deneyimim sınırlıdır. Ekibin iyi bildiği bir stack'i seçmek, teslim riskini herhangi bir framework özelliğinden daha çok düşürür.

## Seçenekler

### Kurulabilen responsive web uygulaması (PWA)

- **Ne zaman:** uygulama store'larda yayımlanmayacaksa, kullanıcılar az ve belliyse ve özellikler tarayıcıya sığıyorsa.
- **Sinyaller:** kişisel bir araç, birkaç personel için iç form veya kontrol listesi, bir iki kişinin kullandığı saha uygulaması, telefonda da çalışması gereken bir admin paneli.
- **Ödünleşimler:** cihaz API'leri native'e göre sınırlıdır; bazı özellikler (arka plan işleri, push bildirimleri, Bluetooth) iOS'ta Android'e göre daha dar desteklenir ya da daha geç gelir. Offline destek service worker ve yerel depolama ile bilinçli olarak kurulmalıdır. Store üzerinden keşfedilme yoktur.
- **İşletme maliyeti:** web uygulamasıyla aynı: nginx veya CDN arkasında statik dosyalar. Kurulum ve service worker için HTTPS zorunludur.

### Flutter

- **Ne zaman:** uygulama App Store'a veya Google Play'e gidiyorsa, müşterilere veya geniş bir kitleye hizmet ediyorsa ya da tarayıcının güvenilir sağlamadığı native özellikler gerekiyorsa.
- **Sinyaller:** müşteriye dönük uygulama, push bildirimleri, arka plan görevleri, Bluetooth, NFC, biyometri, kamera ağırlıklı akışlar, offline-first veri, iş tarafının istediği store varlığı.
- **Ödünleşimler:** web frontend'inin yanında ikinci bir kod tabanı (TypeScript yerine Dart); store incelemesi ve release döngüleri; uygulama güncellemesi kullanıcıya ancak o kurduğunda ulaşır, bu yüzden backend API'si eski sürümlerle uyumlu kalmalıdır (bkz. [REST API tasarımı](../../api/rest/rest-api-design.tr.md)).
- **İşletme maliyeti:** Apple ve Google geliştirici hesapları, imzalama anahtarları ve sertifikalar, iki platform için build pipeline'ı (iOS build'i için macOS gerekir) ve store sayfalarının bakımı.

### React Native (varsayılan değil)

- **Ne zaman:** sadece bir ekip veya müşteri zaten bunda standartlaşmışsa ve proje o ortama uymak zorundaysa.
- **Ödünleşimler:** web ile TypeScript paylaşmak caziptir, ama ekip deneyimi olmadan Expo ve native build iş akışı asıl risk haline gelir.

### Native (Swift / Kotlin) (varsayılan değil)

- Varsayılan değildir. Platforma özel kod, gerekli bir cihaz özelliğini hiçbir paket karşılamıyorsa sadece Flutter plugin'i veya platform channel olarak yazılır.

## Örnek senaryolar

Bunlar kararları açıklayan örnek senaryolardır, gerçek projeler değildir.

- **Senaryo: iki personel için depo sayım aracı.** Küçük, yayımlanmayacak, telefonlar şirket Wi-Fi'ında. **Seçim:** PWA, aynı React + Vite uygulaması ana ekrana kurulur. **Neden:** store gerekmez, release yoktur, güncellemeler her deploy'la gelir.
- **Senaryo: iki kişilik kişisel harcama takibi.** Küçük, iki kullanıcı. **Seçim:** yerel depolama ve API ile senkronizasyonlu PWA. **Neden:** iki kişi için store maliyet ve süreç ekler.
- **Senaryo: müşteri sadakat uygulaması.** Orta, yayımlanacak, push bildirimleri ve QR okuma var. **Seçim:** Flutter. **Neden:** store varlığı, iki platformda güvenilir push ve kamera erişimi.
- **Senaryo: Bluetooth cihazlarla konuşan saha servis uygulaması.** Orta-büyük, çok sayıda teknisyen offline kullanır. **Seçim:** yerel veritabanı ve Bluetooth paketleriyle Flutter. **Neden:** Bluetooth ve offline-first çalışma tarayıcıda, özellikle iOS'ta güvenilir değildir.

## Bir sonraki seviyeye ne zaman geçilir

Aşağıdakilerden biri gerçekleştiğinde PWA'dan Flutter'a geçilir:

- Uygulamanın App Store'da veya Google Play'de listelenmesi gerekiyorsa ya da küçük ve belli bir grubun dışındaki kullanıcılar kuracaksa.
- Gerekli bir özellik hedef telefonlardaki tarayıcıda yoksa veya güvenilir değilse (iOS'ta push, arka plan senkronizasyonu, Bluetooth, NFC, dosya sistemi, biyometri).
- Offline çalışma bir kolaylık olmaktan çıkıp temel gereksinim haline gelirse.
- Kullanıcı sayısı elle destek verilebilecek grubun ötesine geçerse.

Geçiş yolu: backend API'si değişmeden kalır ve Flutter'dan aynen kullanılır. Flutter uygulaması ekran ekran yazılır; mobil kullanıcıların en çok kullandığı akışlarla başlanır. Web uygulaması masaüstü kullanıcılara hizmet etmeye devam eder; PWA, telefonlarda Flutter uygulaması onun yerini alana kadar açık kalabilir.

## Anti-pattern'ler

- Bir veya iki iç kullanıcı için store uygulaması yayımlamak.
- Flutter'a geçmek yerine PWA'yı güvenilir yapamadığı işlere zorlamak (Bluetooth, iOS'ta arka plan konum takibi).
- Ekip veya müşteri standardı yokken yeni bir uygulamaya React Native ile başlamak.
- Eski uygulama sürümlerini bozan bir API'ye karşı mobil uygulama yayımlamak.
- Bir Flutter paketinin zaten karşıladığı özellikler için ayrı native iOS ve Android uygulamaları yazmak.
- "Kurulabilir" olmasını responsive tasarımı atlamak için gerekçe saymak: PWA telefon ekranı için tasarlanmalıdır.
