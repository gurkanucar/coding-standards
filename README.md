# Coding Standards

🇬🇧 English | [🇹🇷 Türkçe](README.tr.md)

My personal engineering standards for projects: frontend, backend, API design, database design and more.

## Structure

```
docs/
├── general/           # Naming, formatting, general principles
├── git/               # Branching, commit messages, PR rules
├── frontend/react/    # React standards
├── backend/java/      # Java / Spring standards
├── api/rest/          # REST API design
├── database/design/   # Database design and naming
├── testing/           # Testing strategy
├── security/          # Security guidelines
├── architecture/      # Architecture and ADRs
└── devops/            # CI/CD, Docker, deployment
```

## Languages

Every document has an English and a Turkish version side by side, like this README:

```
docs/api/rest/
├── naming.md       # English
└── naming.tr.md    # Türkçe
```

## Contributing

- Add every new document in both languages: `name.md` (English) and `name.tr.md` (Turkish).
- Use English kebab-case file names (e.g. `naming-conventions.md`).
- Link the two versions to each other at the top of each file.
- When you change one language, update the other in the same commit.
