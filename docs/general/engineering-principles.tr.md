# Mühendislik Prensipleri

[🇬🇧 English](engineering-principles.md) | 🇹🇷 Türkçe

Bu repo'daki diğer dokümanlar kodda *ne* yapılacağını söyler. Bu doküman işe *nasıl* yaklaştığımı anlatır: nasıl tasarladığımı, nasıl karar verdiğimi ve işler iyi giderken de kötü giderken de bir ekibin nasıl davranmasını istediğimi. Bir kısmı hiç teknik değil. O kısımları bilerek tuttum; çünkü yıllar içinde bir projenin sonucu ve kendi gelişimim için herhangi bir framework seçimi kadar önemli oldular.

## Hızlı kontrol listesi

- [ ] Kod yazmadan önce problemi ve domain'i anlıyorum.
- [ ] Veritabanından ya da framework'ten değil, kullanıcının gözünden tasarlıyorum.
- [ ] Katman ekleyerek değil, azaltarak sadeleştiriyorum.
- [ ] Geri döndürülemeyen her şeyde yavaşlıyorum, vakit istiyorum ve alternatifleri düşünüyorum.
- [ ] Her karar ve durum değişikliği, bir sahibiyle birlikte yazılı.
- [ ] Bir şey bozulduğunda ilk hamle suçlu aramak değil, ekibe yardım etmek.
- [ ] Hedeflerimi yöneticime açıkça ve düzenli olarak söylüyorum.

## Tasarım

**Sistemi kullanıcının gözünden tasarla.** Kullanıcının ne yapmaya çalıştığından ve iş çalıştığında da başarısız olduğunda da ne gördüğünden başlarım: ekran, hata mesajı, ne kadar beklediği, iki kez tıklarsa ne olduğu. Tablolar, sınıflar ve endpoint'ler bundan çıkar. Teknik olarak temiz ama kullanması kafa karıştıran bir tasarım yine de kötü bir tasarımdır.

**Sadelik azaltmayla gelir.** Güzellik sadeliktedir ve sadeliğe bir şeyler çıkararak ulaşılır: bir katman eksik, bir soyutlama eksik, bir config seçeneği eksik, bir servis eksik. Tek implementasyonu olan bir interface, bir kez yaşanan bir problem için genel bir framework ya da aynı uygulamadaki bir scheduled job yeterken bir message broker eklemem. Her ek parça yerini hak etmelidir. Kod seviyesindeki somut limitler (sınıf ve method boyutu, parametre sayısı, guard clause'lar) [../backend/code-structure.tr.md](../backend/code-structure.tr.md) içindedir.

**Geri döndürülemeyen işlemlerde acele etme.** Veri silmek, toplu güncelleme, yıkıcı bir migration, binlerce kullanıcıya mesaj göndermek, açık bir API değişikliği: bunlar geri alınamaz. Bunlarda baskı altında hareket etmek yerine vakit isterim, alternatifleri düşünürüm (soft delete, dry run, önce yedek, kademeli yayın) ve bunları tetikleyen kullanıcılar için onaylı ya da iki adımlı bir akış kurarım. Geri alınamayan bir şey için "bir saate lazım" nadiren doğrudur.

**Domain bilgisi teknolojiden az önemli değildir.** İşin gerçekte nasıl yürüdüğünü bilmek (yoklamanın nasıl alındığı, bir faturanın nasıl düzeltildiği, bir muhasebecinin ay sonunda ne beklediği) herhangi bir kütüphaneden daha çok bug önler. Henüz anlamadığım bir problem için kod yazmam. İşi yapan insanlara sorarım, mevcut süreci okurum ve kuralları modellemeden önce yazarım.

## Kararlar ve dokümantasyon

**Her statü ve karar yazılıdır.** Kim neye, ne zaman ve neden karar verdi; bir görevin sahibi kim; bir iş hangi durumda. Koridorda ya da bir görüşmede alınan karar, ticket'a, dokümana ya da karar kaydına yazılana kadar yoktur. Bu bürokrasi değildir: sorumluluğu netleştirir, aynı tartışmanın tekrar yaşanmasını önler ve sonra biri "bu neden böyle?" diye sorduğunda herkesi korur.

**Bilgi edinilmeden iş yarısı bile bitmiş sayılmaz.** Tahmin vermeden ya da geliştirmeye başlamadan önce öğrenirim: gereksinimi, uç durumları, mevcut sistemi, kısıtları. Bunlar olmadan koda başlamak hızlı hissettirir ama genelde yanlış şeyi yapıp iki kez yapmak demektir. Bilgi toplamak işten önceki bir gecikme değil, işin parçasıdır.

## İşler ters gittiğinde

**Önce ekibi destekle; suçlu arama.** Production bozulduğunda ilk refleks onu düzeltmeye yardım etmek ve kullanıcıları korumaktır. O anda "kim yaptı?" en işe yaramaz sorudur ve bu soruyu sormak insanların bir dahaki sefere hatalarını saklamasına yol açar. Düzeltmeden sonra süreçte buna neyin izin verdiğine bakarız ve onu değiştiririz.

**Debugging'de alçakgönüllü ol.** Bazen sorun hiç kodda değildir. Bir modülü yeniden yazmadan önce sıkıcı şeyleri kontrol ederim: kabloyu, USB port'unu, ağı, ortamın config'ini, gerçekten deploy edilmiş versiyonu, saati. Kabloyu ya da USB port'unu değiştirmek şaka değil, gerçek bir debugging adımıdır. Kodumun doğru, dünyanın yanlış olduğunu varsaymak kısa bir problemi uzun bir probleme çevirmenin yoludur.

## Kariyer ve gelişim

**Hedeflerin konusunda talepkâr ol.** Terfi ya da iç kadro istiyorsam bunu yöneticime açıkça söylerim ve yılda bir kez değil, sürekli söylemeye devam ederim. Kimse bilmediği bir hedefi destekleyemez ve sessizce iyi iş çıkarmak görülmekle aynı şey değildir. İstemek işin bir parçasıdır.

**Practice makes perfect.** Yetkinlik tekrarla gelir: inşa etmek, bozmak, başkalarının kodunu okumak, aynı tür işi kolaylaşana kadar yapmak.

**İmkânsızı başarmanın yolu çoğu zaman şartları değiştirmektir.** Bir hedef mevcut kısıtlar altında imkânsız göründüğünde, onlara daha çok yüklenmek yerine kısıtları sorgularım: farklı bir kapsam, farklı bir teslim tarihi, farklı bir ekip yapısı, farklı bir araç, farklı bir çalışma yeri. "İmkânsız" olan pek çok şey tek bir şart değişince sıradanlaşır.

## İlgili dokümanlar

- [../backend/code-structure.tr.md](../backend/code-structure.tr.md): kod seviyesindeki limitler ve katmanlara uygulanan sadelik kuralları
- [../architecture/technology-selection/messaging.tr.md](../architecture/technology-selection/messaging.tr.md): ihtiyaca uyan en basit teknolojiyi seçmek
