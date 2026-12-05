# Engineering Handbook

[🇬🇧 English](README.md) | 🇹🇷 Türkçe

Yazılımı nasıl tasarlıyor, geliştiriyor, test ediyor ve yayına alıyorum: mimari ve proje yapısı, backend, API ve veritabanı tasarımı, güvenlik, test, frontend ve mobil; gerçek projelerden derlendi.

## Yapı

```
docs/
├── general/           # İsimlendirme, formatlama, genel prensipler
├── git/               # Branch stratejisi, commit mesajları, PR kuralları
├── frontend/react/    # React standartları
├── backend/           # Backend standartları (Java / Spring'e özel olanlar java/ altında)
├── mobile/flutter/    # Flutter standartları ve paket tarifleri
├── api/rest/          # REST API tasarımı
├── database/design/   # Veritabanı tasarımı ve isimlendirme
├── testing/           # Test stratejisi
├── security/          # Güvenlik kuralları
├── architecture/      # Mimari, ADR'ler ve teknoloji seçimi
└── devops/            # CI/CD, Docker, deployment
examples/              # Dokümanlarda kullanılan çalıştırılabilir örnekler (örn. testing/)
```

## Diller

Her dokümanın İngilizce ve Türkçe sürümü, bu README'deki gibi yan yana durur:

```
docs/api/rest/
├── naming.md       # English
└── naming.tr.md    # Türkçe
```

## Docs sitesi

Dokümanlar arama, yan menü ve dil seçicisi olan bir site olarak da yayımlanır:
https://gurkanucar.github.io/engineering-handbook/

Site aynı Markdown dosyalarından [VitePress](https://vitepress.dev/) ile üretilir ve `main`'e yapılan her push'ta GitHub Pages'e deploy edilir. Yerelde çalıştırmak için:

```bash
pnpm install
pnpm docs:dev      # http://localhost:5173/engineering-handbook/
pnpm docs:build    # production build, çıktı docs/.vitepress/dist altında
```

### Dokümanları bir LLM ile kullanmak

- Her sayfada bir **Sayfayı kopyala** butonu (Markdown olarak kopyala, Markdown olarak görüntüle, ChatGPT/Claude ile aç) ve bir **Markdown olarak indir** butonu var.
- Her sayfa düz Markdown olarak da sunulur: adresinin sonuna `.md` ekleyin, örn. `/engineering-handbook/tr/backend/code-structure.md`.
- [`llms.txt`](https://gurkanucar.github.io/engineering-handbook/llms.txt) bütün İngilizce dokümanları linkleriyle listeler ([llmstxt.org](https://llmstxt.org/) formatı).
- [`llms-full.txt`](https://gurkanucar.github.io/engineering-handbook/llms-full.txt) bütün İngilizce dokümanları tek bir dosyada tutar; bir sohbete veya projeye eklemeye hazırdır.

Yeni dokümanlar yan menüye otomatik eklenir. Bir klasörün `README.md` dosyası o klasörün giriş sayfasıdır; yan menü bu README'deki linklerin sırasını izler.

## Katkı

- Her yeni dokümanı iki dilde ekle: `name.md` (İngilizce) ve `name.tr.md` (Türkçe).
- Dosya adları İngilizce ve kebab-case olsun (örn. `naming-conventions.md`).
- Her dosyanın başında diğer dildeki sürüme link ver.
- Bir dili güncellediğinde diğerini de aynı commit'te güncelle.
