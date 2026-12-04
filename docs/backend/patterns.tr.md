# Pattern Sözlüğü

[🇬🇧 English](patterns.md) | 🇹🇷 Türkçe

Bu sözlük, job'lar, mesajlar ve dağıtık çağrılarla yapılan backend işlerinde sürekli karşımıza çıkan pattern'lere isim verir. Her madde, pattern'in hangi problemi çözdüğünü, bir iki cümleyle nasıl çalıştığını ve pratikte nerede gösterildiğini söyler. Pattern'ler geneldir, bir dile veya framework'e bağlı değildir; Spring Boot isimleri (Resilience4j, JobRunr) sadece örnek olarak verilmiştir. Çözümlü örnekler (A, B, C) [Asenkron İşler, Scheduler ve Mesajlaşma](async-jobs-and-messaging.tr.md) dokümanındadır.

## Hızlı başvuru

| Pattern | Çözdüğü problem | Gösterildiği yer |
| --- | --- | --- |
| Outbox | DB yazma + mesaj yayını atomik olmalı (dual write) | Async dokümanı, Case A ve Case C |
| Inbox / idempotent consumer | At-least-once teslimat aynı mesajı iki kez işletir | Async dokümanı, bölüm 5 ve Case A |
| Saga | Servisler arası çok adımlı bir işlem yarıda patlar | — |
| 2PC / XA | Birden fazla kaynakta atomik commit | — (kaçın; outbox veya saga kullan) |
| CQRS | Okuma ve yazma farklı modeller ister | — |
| Teslimat semantiği | Bir mesaj kaç kez gelebilir | Async dokümanı, bölüm 5 ve 6 |
| Resilience | Başka sistemlere çağrılar patlar, takılır veya aşırı yüklenir | [Dış Servisler ve Dosyalar](external-services-and-files.tr.md) |
| Tetik türleri | Bir job ne zaman ve ne sıklıkla çalışır | Async dokümanı, Case B ve Case C |

**Sezgi:** Bu listede aşağı indikçe pattern "kodumu nasıl düzenlerim" sorusuna, yukarı çıktıkça "sistemler birbiriyle nasıl güvenilir konuşur" sorusuna cevap verir.

## Outbox

**Problem:** Bir işlem hem DB'ye yazar hem mesaj publish eder. İkisi birlikte commit edilemez (dual write); biri başarılı olurken diğeri patlayabilir.

**Nasıl:** Mesajı iş verisiyle **aynı transaction'da** bir `outbox` tablosuna yaz. Ayrı bir relay publish edilmemiş satırları okur, publish eder ve publish edildi olarak işaretler. Mesaj en az bir kez gider ve sadece iş verisi commit olduysa gider.

```java
@Transactional
public void closeLesson(UUID lessonId) {
    if (lessonRepo.closeIfOpen(lessonId) == 0) return;        // idempotent (OPEN->CLOSED)
    outboxRepo.save(OutboxMessage.of(lessonId, "LessonClosed",
                    writeJson(new LessonClosedEvent(lessonId, Instant.now()))));
    // lesson + outbox are committed together
}
```

**Pratikte:** Case A (outbox'a yazma), Case C (ShedLock'lu relay). DB tabanlı bir job'ı iş transaction'ı içinde enqueue etmek, broker olmadan aynı fikirdir (Case B). API seviyesindeki kurallar [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md)'nin 11. bölümündedir.

## Inbox / idempotent consumer

**Problem:** At-least-once teslimatta aynı mesaj birden fazla kez gelebilir (relay retry'ı, çökme veya rebalance sonrası broker'ın yeniden teslimi).

**Nasıl:** İşlenen her mesajın id'sini kaydet (UNIQUE key'li bir inbox tablosu) ya da sonucun natural key'ine UNIQUE constraint koyup işten önce kontrol et. İkinci teslimat etkisiz kalır.

**Pratikte:** Case A (`reports.lesson_id UNIQUE` + `existsByLessonId`) ve [Asenkron İşler, Scheduler ve Mesajlaşma](async-jobs-and-messaging.tr.md)'nın 5. bölümü.

## Saga

**Problem:** Bir iş işlemi birden fazla servise veya veritabanına yayılır (stok ayır, karttan çek, gönderi oluştur) ve önceki adımlar commit olduktan sonra bir adım patlar.

**Nasıl:** İşlemi lokal transaction'lara böl. Her adımın, sonraki bir adım patlarsa çalışan bir **telafi aksiyonu** (compensation) vardır (stoğu serbest bırak, ödemeyi iade et). İki stil vardır:

- **Orkestrasyon:** Tek bir koordinatör her servise sıradaki adımı söyler ve telafileri tetikler. Akış tek bir yerden görünür.
- **Koreografi:** Her servis bir önceki servisin event'ine tepki verir. Merkezi koordinatör yoktur, ama akış servislere dağılır ve takibi zorlaşır.

Saga atomiklik değil, eventual consistency sağlar: adımlar arasında sistem görünür biçimde ara bir durumdadır.

Yukarıdaki örneğin akışı: bir adım patlarsa, daha önce commit olmuş adımların telafi aksiyonları çalışır.

```mermaid
flowchart LR
    A["Stok ayır"] -->|ok| B["Karttan çek"]
    B -->|ok| C["Gönderi oluştur"]
    C -->|ok| D["Tamam"]
    C -->|patlar| RB["Ödemeyi iade et"]
    RB --> RA["Stoğu serbest bırak"]
    B -->|patlar| RA
```

## 2PC / XA

**Problem:** Birden fazla kaynaktaki (iki veritabanı, bir veritabanı ve bir broker) değişiklikleri atomik olarak commit etmek.

**Nasıl:** Bir koordinatör her katılımcıdan hazırlanmasını ister, sonra hepsine commit ya da hepsine rollback söyler. Güçlü tutarlılık sağlar, ama katılımcılar koordinatörü beklerken lock tutar ve koordinatör çökerse takılı kalabilirler. Ölçekte pratik değildir. **Outbox ve saga pragmatik alternatiflerdir.**

## CQRS

**Problem:** Yazmak için iyi olan model (normalize, doğrulanmış, transaction'lı) okumak için kötüdür (ekranlar join'lenmiş, denormalize, önceden toplanmış veri ister) ya da tersi.

**Nasıl:** Okuma modelini yazma modelinden ayır. Bu bir spektrumdur: aynı DB üzerinde ayrı sorgu sınıfları ve projection'lar; salt okunur view'lar veya replikalar; event'lerle beslenen tamamen ayrı bir read store (örneğin bir arama indeksi). İleri gittikçe **eventual consistency**'yi daha fazla kabul edersin: bir okuma kısa süreliğine son yazmadan eski veriyi gösterebilir.

## Teslimat semantiği

| Garanti | Anlamı | Risk |
| --- | --- | --- |
| At-most-once | Sıfır veya bir kez teslim edilir | Mesaj kaybolabilir |
| At-least-once | Bir veya daha fazla kez teslim edilir | Çift işlem |
| Exactly-once | Tam olarak bir kez teslim edilir ve işlenir | Uçtan uca sağlamak zordur ve belirli kurulumlarla sınırlıdır |

**Pratikte:** At-least-once teslimat + idempotent consumer kullan. Sonuç "effectively once"tır: mesaj iki kez gelebilir ama etkisi bir kez olur. Bir broker'ı at-least-once yapan şey manuel ack'tir (ack'i sadece iş bittikten sonra ver); bkz. [Asenkron İşler, Scheduler ve Mesajlaşma](async-jobs-and-messaging.tr.md), bölüm 6.

## Resilience

Başka sistemlere yapılan çağrılar patlar, yavaşlar veya takılır. Standart araç seti (Spring'de: Resilience4j):

| Araç | Ne yapar |
| --- | --- |
| Timeout | Belli bir süreden sonra beklemeyi bırakır. Her dışa giden çağrıda zorunludur; yoksa thread'ler birikir ve pool kilitlenir. |
| Retry + back-off | Artan aralıklarla tekrar dener. Sadece idempotent çağrılar ya da idempotency key ile gönderilen çağrılar için. |
| Circuit breaker | Tekrarlanan hatalardan sonra bir süre çağırmayı keser. Durumlar: **closed** (çağrılar geçer), **open** (çağrılar hemen hata alır), **half-open** (birkaç deneme çağrısı tekrar kapanıp kapanmayacağına karar verir). |
| Bulkhead | Her dependency'ye kendi sınırlı thread veya connection pool'unu verir; tek bir yavaş dependency her şeyi tüketemez. |
| Rate limiting | Bir zaman penceresinde yapılan veya kabul edilen çağrı sayısını sınırlar. |

**Pratikte:** Dışa giden çağrılar [Dış Servisler ve Dosyalar](external-services-and-files.tr.md)'da; idempotency key ve retry'lı dış çağrı Case A'da; DB'den sayılan iş kuralı rate limit'i Case B'de.

## Tetik türleri

Bir job nasıl başlatılır:

| Tetik | Anlamı | Örnek |
| --- | --- | --- |
| `enqueue` | Bir event oldu: şimdi, bir kez çalıştır | "Bu raporu üret" (Case B) |
| `schedule(instant)` | Gelecekte bir anda, bir kez çalıştır | "Dersten 24 saat önce hatırlatma gönder" |
| `@Recurring` / `@Scheduled` | Takvime göre tekrar tekrar çalıştır | Outbox relay, gece temizliği (Case C) |

Job sistemi olmadan `enqueue` status tablosunda bir satır + poller'a, tekrarlayan job'lar ise çok instance'ta `@Scheduled` + ShedLock'a dönüşür; bkz. [Asenkron İşler, Scheduler ve Mesajlaşma](async-jobs-and-messaging.tr.md), Case C.

## İlgili dokümanlar

- [Asenkron İşler, Scheduler ve Mesajlaşma](async-jobs-and-messaging.tr.md)
- [Dış Servisler ve Dosyalar](external-services-and-files.tr.md)
- [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md): bölüm 10 (Idempotency-Key) ve 11 (outbox/inbox)
- [Mesajlaşma](../architecture/technology-selection/messaging.tr.md)
