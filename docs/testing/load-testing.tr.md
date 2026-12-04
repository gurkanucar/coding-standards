# Yük Testi ve Performans

[🇬🇧 English](load-testing.md) | 🇹🇷 Türkçe

Bu doküman, API endpoint'lerinin dayanıklılığını ölçmek, darboğazları tespit etmek ve veritabanı performansını iyileştirmek için izlenecek adımları içerir. Fonksiyonel testler [backend-testing.tr.md](backend-testing.tr.md), [api-testing-postman.tr.md](api-testing-postman.tr.md) ve [e2e-testing-playwright.tr.md](e2e-testing-playwright.tr.md) içinde anlatılır; bu doküman sadece yük ve performansla ilgilenir.

## 1. Test araçları ve başlangıç metrikleri

- **Araç:** `k6` veya benzeri yük testi araçları kullanılır.
- **Başlangıç yükü:** Saniyede 100 TPS (Transaction Per Second) ile başlanır.
- **Hedef süre:** Yüksek TPS hedeflerinde (örn. 1000 TPS) maksimum yanıt süresi (latency) **50 ms ve altı** olmalıdır (özellikle cache mekanizmaları devredeyken).

## 2. Test aşamaları ve öncelik sırası (isolation strategy)

Sorunun kaynağını (network, uygulama, DB) doğru tespit edebilmek için testler karmaşıklık sırasına göre yapılır:

1. **Baseline (referans) testi:**
   - **Endpoint:** `/healthcheck`
   - **Amaç:** Uygulamanın en boş halindeki yanıt süresini ve ağ gecikmesini görmek.
2. **No-IO (işlemsiz) testler:**
   - Veritabanına gitmeyen, sadece hesaplama yapan veya statik dönen endpoint'ler.
   - **Amaç:** Uygulama sunucusunun (CPU/RAM) ham kapasitesini ölçmek.
3. **Okuma odaklı DB testleri:**
   - **Endpoint:** `/get` ve `/list`
   - **Amaç:** Veritabanı okuma performansını ölçmek.
4. **Yazma odaklı DB testleri:**
   - **Endpoint:** `create` / `update`
   - **Not:** Bu işlemler veritabanını en çok şişiren ve kilitlenmelere (lock) yol açabilen işlemlerdir. Dikkatli izlenmelidir.
5. **Karmaşık işlemler:**
   - İş mantığının yoğun olduğu (complex API) senaryolar en son test edilir.

Test boyunca uygulamanın ve veritabanının CPU, bellek ve bağlantı havuzu kullanımı izlenir; metrikler ve dashboard'lar [../backend/observability.tr.md](../backend/observability.tr.md) içinde anlatılır. Sadece k6 çıktısına bakmak, darboğazın nerede olduğunu söylemez.

## 3. Kapasite planlama ve ölçeklendirme (scaling)

- **Tek instance kapasitesi:** Önce **tek bir instance'ın (pod/container)** maksimum ne kadar yük kaldırdığı tespit edilir.
- **Kademeli artış:** Tek instance limiti görüldükten sonra instance sayısı artırılarak (scale-out) test tekrarlanır.
- **Durma noktası:** Örneğin 4 instance ile maksimum kapasite zorlanır; `Error Rate`'in arttığı veya `Latency`'nin kabul edilemez seviyeye geldiği nokta "sistemin limiti" olarak kabul edilir.

## 4. Hedef belirleme (gerçekçi senaryolar)

Yük testinin sonu yoktur; bu yüzden "sonsuz scale" yerine müşteri odaklı hedefler konur:

- **Mevcut trafik analizi:** Uygulamanın şu an aldığı maksimum trafik belirlenir.
- **Güvenlik marjı:** Beklenen maksimum trafiğin **x2 veya x3 katı** yükü kaldırması genellikle yeterlidir.
- **Stress test:** Sistemin kırılma noktasını görmek için maksimum trafiğin **x10 katı** denenebilir.

## 5. Veritabanı ve optimizasyon stratejileri

Test sonuçlarına göre darboğaz veritabanındaysa şu adımlar izlenir:

- **Execution plan analizi:** Yavaş sorguların `EXPLAIN ANALYZE` çıktılarına bakılır.
- **Indexing:** Sorgu planına göre eksik indeksler tamamlanır.
- **Caching (önbellekleme):**
  - DB optimizasyonu ve indeksler yeterli performansı sağlıyorsa (anlık yük azsa) cache mekanizmasına gerek kalmayabilir.
  - Ancak 1000 TPS gibi yüksek yüklerde ve 50 ms altı yanıt süreleri için **cache** şarttır.

Sorgu iyileştirme (N+1, indeks, sayfalama) [../backend/persistence-and-queries.tr.md](../backend/persistence-and-queries.tr.md), cache'in ne zaman ve nasıl kullanılacağı [../backend/caching-and-otp.tr.md](../backend/caching-and-otp.tr.md) içinde anlatılır.

## 6. Yüzdelik değerler: p50, p90, p95, p99 ve max

- **p50 (medyan):** İsteklerin tam ortasındaki değerdir. Kullanıcıların yarısı bu süreden daha hızlı, diğer yarısı daha yavaş yanıt almıştır.
- **p90:** İsteklerin %90'ı bu süreden daha hızlı tamamlanmıştır. En yavaş kalan %10'luk kesimi (anlık takılmaları) görmezden gelir.
- **p95 (altın standart):** İsteklerin %95'i bu sürenin altındadır. Sadece en yavaş %5'lik (istisnai) durumlar dışarıda bırakılır. Performans hedefi genelde buraya göre konur.
- **p99 (kritik):** İsteklerin %99'u bu süreden hızlıdır. Neredeyse tüm kullanıcıların yaşadığı en kötü senaryoyu gösterir. Çok kritik (finans, bankacılık) sistemlerde buraya bakılır.
- **Max:** Sisteme gelen en yavaş istektir. Bazen anlık bir network kopması yüzünden 10 saniye sürebilir; bu yüzden yanıltıcı olabilir.

Özetle: p95 = 50 ms diyorsak, "Web siteme giren 100 kişiden 95'i cevabı 50 milisaniye veya daha kısa sürede aldı" demektir.

## 7. Örnek k6 script'i

```js
import http from 'k6/http';
import { check, sleep, group } from 'k6';

// Test konfigürasyonu
export const options = {
  // 1. Yük senaryosu (stages)
  // "Önce yavaş yavaş, sonra yüklenelim" stratejisi
  stages: [
    { duration: '30s', target: 10 },  // Isınma: 30 saniyede 10 kullanıcıya çık
    { duration: '1m',  target: 50 },  // Yükleme: 1 dakika boyunca 50 kullanıcı (yaklaşık 50 TPS)
    { duration: '1m',  target: 100 }, // Stress: 100 kullanıcıya çık (yaklaşık 100 TPS)
    { duration: '30s', target: 0 },   // Soğuma: Yavaşça testi bitir
  ],

  // 2. Başarı kriterleri (thresholds)
  // "Maksimum API yanıtı 50 ms civarında olmalı" hedefine göre
  thresholds: {
    // Tüm hataların oranı %1'den az olmalı
    http_req_failed: ['rate<0.01'], 
    
    // İsteklerin %95'i 50 ms altında tamamlanmalı (sıkı kural)
    // Bu sağlanamazsa test başarısız sayılır.
    http_req_duration: ['p(95)<50'], 
  },
};

// Test edilecek base URL (değiştirilebilir)
const BASE_URL = 'http://localhost:8080';

export default function () {
  
  // A. Healthcheck testi (IO işlemi yapmayan / hafif yük)
  group('Healthcheck (No-IO)', function () {
    const res = http.get(`${BASE_URL}/healthcheck`);
    
    check(res, {
      'status is 200': (r) => r.status === 200,
    });
  });

  // B. DB okuma testi (/list veya /get)
  group('API List (DB Read)', function () {
    // Burada DB'ye giden endpoint çağrılır
    const res = http.get(`${BASE_URL}/api/v1/products`);

    check(res, {
      'status is 200': (r) => r.status === 200,
      // İçerik kontrolü de yapılabilir (isteğe bağlı)
      'body size > 0': (r) => r.body.length > 0,
    });
  });

  // Her sanal kullanıcı (VU) işlem arası 1 saniye bekler.
  // 100 VU = saniyede yaklaşık 100 istek (TPS) demektir.
  sleep(1);
}

// k6 run load_test.js
```

Script `load_test.js` olarak kaydedilip `k6 run load_test.js` ile çalıştırılır.

### VU sayısı ve gerçek istek hızı

"100 VU ≈ 100 TPS" bir yaklaşımdır. `sleep(1)` kullanan bir script'te her VU, bir iterasyonu yaklaşık `1 s + yanıt süresi` içinde bitirir; yani iterasyon hızı kabaca `VU sayısı ÷ (1 s + yanıt süresi)` olur. Yukarıdaki script'te her iterasyon 2 request attığı için (healthcheck ve list) gerçek request hızı bunun yaklaşık iki katıdır. Yanıt süresi uzadıkça da hız düşer.

Belirli bir hızı tam olarak vermek gerekiyorsa k6'nın `constant-arrival-rate` executor'ü kullanılır. Bu executor, yanıt süresinden bağımsız olarak saniyede sabit sayıda iterasyon başlatır; bu durumda `sleep(1)` gerekmez:

```js
export const options = {
  scenarios: {
    steady_load: {
      executor: 'constant-arrival-rate',
      rate: 100,           // her timeUnit'te başlatılan iterasyon sayısı
      timeUnit: '1s',
      duration: '2m',
      preAllocatedVUs: 50, // başta hazırlanan VU sayısı
      maxVUs: 200,         // yanıtlar yavaşlarsa k6 en fazla bu kadar VU açar
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<50'],
  },
};
```

Buradaki `rate` iterasyon sayısıdır; iterasyon başına 2 request atan script'te `rate: 100` saniyede yaklaşık 200 request demektir.
