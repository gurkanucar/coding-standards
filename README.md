# Engineering Handbook

🇬🇧 English | [🇹🇷 Türkçe](README.tr.md)

How I design, build, test and ship software: architecture and project structure, backend, API and database design, security, testing, frontend and mobile, drawn from real projects.

## Structure

```
docs/
├── general/           # Naming, formatting, general principles
├── git/               # Branching, commit messages, PR rules
├── frontend/react/    # React standards
├── backend/           # Backend standards (Java / Spring specifics in java/)
├── mobile/flutter/    # Flutter standards and package recipes
├── api/rest/          # REST API design
├── database/design/   # Database design and naming
├── testing/           # Testing strategy
├── security/          # Security guidelines
├── architecture/      # Architecture, ADRs and technology selection
└── devops/            # CI/CD, Docker, deployment
examples/              # Runnable examples used by the documents (e.g. testing/)
```

## Languages

Every document has an English and a Turkish version side by side, like this README:

```
docs/api/rest/
├── naming.md       # English
└── naming.tr.md    # Türkçe
```

## Docs site

The documents are also published as a website with search, a sidebar and a language switcher:
https://gurkanucar.github.io/engineering-handbook/

The site is built with [VitePress](https://vitepress.dev/) from the same Markdown files and deployed to GitHub Pages on every push to `main`. To run it locally:

```bash
pnpm install
pnpm docs:dev      # http://localhost:5173/engineering-handbook/
pnpm docs:build    # production build into docs/.vitepress/dist
```

### Using the documents with an LLM

- Every page has a **Copy page** button (copy as Markdown, view as Markdown, open in ChatGPT/Claude) and a **Download as Markdown** button.
- Every page is also served as plain Markdown: add `.md` to its URL, e.g. `/engineering-handbook/backend/code-structure.md`.
- [`llms.txt`](https://gurkanucar.github.io/engineering-handbook/llms.txt) lists every English document with its link ([llmstxt.org](https://llmstxt.org/) format).
- [`llms-full.txt`](https://gurkanucar.github.io/engineering-handbook/llms-full.txt) holds every English document in one file, ready to attach to a chat or a project.

New documents appear in the sidebar automatically. A folder's `README.md` is its index page; the sidebar follows the order of the links in that README.

## Contributing

- Add every new document in both languages: `name.md` (English) and `name.tr.md` (Turkish).
- Use English kebab-case file names (e.g. `naming-conventions.md`).
- Link the two versions to each other at the top of each file.
- When you change one language, update the other in the same commit.
