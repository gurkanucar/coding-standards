# Coding Standards

[🇬🇧 English](README.md) | 🇹🇷 Türkçe

Projelerimde kullandığım mühendislik standartları: frontend, backend, API tasarımı, veritabanı tasarımı ve daha fazlası.

## Yapı

```
docs/
├── general/           # İsimlendirme, formatlama, genel prensipler
├── git/               # Branch stratejisi, commit mesajları, PR kuralları
├── frontend/react/    # React standartları
├── backend/java/      # Java / Spring standartları
├── api/rest/          # REST API tasarımı
├── database/design/   # Veritabanı tasarımı ve isimlendirme
├── testing/           # Test stratejisi
├── security/          # Güvenlik kuralları
├── architecture/      # Mimari ve ADR'ler
└── devops/            # CI/CD, Docker, deployment
```

## Diller

Her dokümanın İngilizce ve Türkçe sürümü, bu README'deki gibi yan yana durur:

```
docs/api/rest/
├── naming.md       # English
└── naming.tr.md    # Türkçe
```

## Katkı

- Her yeni dokümanı iki dilde ekle: `name.md` (İngilizce) ve `name.tr.md` (Türkçe).
- Dosya adları İngilizce ve kebab-case olsun (örn. `naming-conventions.md`).
- Her dosyanın başında diğer dildeki sürüme link ver.
- Bir dili güncellediğinde diğerini de aynı commit'te güncelle.
