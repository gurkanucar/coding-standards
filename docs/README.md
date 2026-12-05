---
layout: home
hero:
  name: Engineering Handbook
  text: How I design, build, test and ship software
  tagline: Architecture, backend, API and database design, security, testing, frontend and mobile, drawn from real projects. Every page is in English and Turkish.
  actions:
    - theme: brand
      text: Project Structure
      link: /architecture/project-structure
    - theme: alt
      text: REST API Design
      link: /api/rest/rest-api-design
    - theme: alt
      text: Backend
      link: /backend/
    - theme: alt
      text: GitHub
      link: https://github.com/gurkanucar/engineering-handbook
features:
  - title: Architecture and Project Structure
    details: The feature-first modular monolith shared by every stack, one-way dependencies, public surfaces between features, and boundaries checked in CI.
    link: /architecture/
  - title: Technology Selection
    details: Which backend, database, broker, frontend, mobile, auth and deployment stack to pick, by project scale.
    link: /architecture/technology-selection/
  - title: Backend
    details: Layers, queries, async jobs and outbox, caching, observability and deployment, plus project layouts for Spring Boot, Go, TypeScript and PocketBase.
    link: /backend/
  - title: REST API Design
    details: URLs, methods, status codes, error format, pagination, validation, idempotency, async jobs, i18n, versioning.
    link: /api/rest/rest-api-design
  - title: Database Design
    details: Naming, data types, relationships, constraints, indexes, soft delete and audit, multi-tenancy, migrations.
    link: /database/design/database-design
  - title: Security
    details: The vulnerabilities projects most often ship with, from BOLA and JWT mistakes to exposed actuators and open database ports, with vulnerable and fixed examples.
    link: /security/
  - title: Testing
    details: Integration tests with Testcontainers, API tests with Postman, E2E with Playwright and load tests with k6, with runnable examples.
    link: /testing/
  - title: React + Vite
    details: Project setup, feature architecture, shadcn/ui components and admin layout, TanStack Query, Zustand, routing, error handling, deployment.
    link: /frontend/react/
  - title: Flutter
    details: Project setup and builds, go_router, localization, storage, permissions, notifications, media and 40+ package recipes.
    link: /mobile/flutter/
  - title: Git
    details: Semantic versioning, Conventional Commits and versions bumped automatically from commit history.
    link: /git/
  - title: General Principles
    details: Guard clauses and early return, and the engineering principles behind the rest of the handbook.
    link: /general/
---

## Use it with an LLM

Every page has **Copy page** and **Download as Markdown** buttons, and adding `.md` to a page's URL returns it as plain Markdown. [`llms.txt`](/llms.txt) lists every English document, and [`llms-full.txt`](/llms-full.txt) holds all of them in one file, ready to attach to a chat or a project.
