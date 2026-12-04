# Versioning and Commit Messages

🇬🇧 English | [🇹🇷 Türkçe](versioning-and-commits.tr.md)

This doc defines how releases are numbered and how commit messages are written. The two rules are linked: every release has a Semantic Version (`MAJOR.MINOR.PATCH`), and every commit follows Conventional Commits, so the next version can be computed from the commit history instead of being decided by hand. The rules apply to every project regardless of language: backend services, frontends, mobile apps and libraries.

## Quick checklist

- [ ] Every release has a version `MAJOR.MINOR.PATCH`, tagged in git as `vMAJOR.MINOR.PATCH`.
- [ ] Breaking change → MAJOR, backward-compatible feature → MINOR, backward-compatible fix → PATCH.
- [ ] Pre-release and build suffixes are added after the three-part core, never in place of it.
- [ ] Every commit message follows `type(scope): description`.
- [ ] Messages are short: one subject line, imperative, lowercase, no trailing period.
- [ ] Breaking changes are marked with `!` or a `BREAKING CHANGE:` footer.
- [ ] The commit format is checked in CI, and the version and changelog are generated from commits.

## Semantic Versioning

A version has three numbers: `MAJOR.MINOR.PATCH`.

| Part | Bump when | Example |
| --- | --- | --- |
| MAJOR | A backward-incompatible change to the public contract (API, event schema, library interface) | `1.7.3` → `2.0.0` |
| MINOR | A new feature that is backward compatible | `1.7.3` → `1.8.0` |
| PATCH | A backward-compatible bug fix | `1.7.3` → `1.7.4` |

When a part is bumped, the parts to its right reset to zero. The version is a promise to whoever depends on you: a MINOR or PATCH upgrade must be safe to take without changing their code.

**What counts as breaking** is decided by the public contract, not by the size of the change. Removing or renaming a field, making an optional request field required, changing a type or an error code, or removing an endpoint is breaking. Adding an optional field or a new endpoint is not. For HTTP APIs, when a breaking change needs a new API version (`/v2`) is covered in [../api/rest/rest-api-design.md](../api/rest/rest-api-design.md).

### Pre-release and build suffixes

The core always stays three parts. Extra information is added as a suffix:

| Form | Meaning | Example |
| --- | --- | --- |
| `-<pre-release>` | A version that is not final yet | `2.0.0-rc.1`, `2.0.0-beta.3` |
| `+<build>` | Build metadata; identifies the build, not the release | `1.4.2+build.57`, `1.4.2+sha.3f9c2a1` |

Ordering rules:

- A pre-release is lower than the final version: `2.0.0-rc.1` < `2.0.0-rc.2` < `2.0.0`.
- Build metadata is ignored when comparing versions: `1.4.2+build.57` and `1.4.2+build.58` are the same release.

```text
✅ 2.0.0-rc.1      ✅ 1.4.2+build.57      ✅ 1.4.2
❌ 2.0-rc1         ❌ 1.4.2.57            ❌ v1.4   (the core must have three parts)
```

**Before 1.0.0** (`0.y.z`) the contract is not considered stable. Move to `1.0.0` when the first real consumer depends on it.

**Tags:** releases are tagged in git as `v1.4.2`. The same version is shown in the app (health/info endpoint, about screen, logs) so a bug report can be matched to the exact code.

## Conventional Commits

Every commit message has this form:

```text
type(scope): description

[optional body]

[optional footer]
```

- **type**: what kind of change it is (table below).
- **scope** (optional): the area of the code, such as `auth`, `orders`, `api`, `deps`.
- **description**: what the commit does, in the imperative ("add", not "added" or "adds").

### Commit types

| Type | Used for | Version effect |
| --- | --- | --- |
| `feat` | A new feature for the user or the API consumer | MINOR |
| `fix` | A bug fix | PATCH |
| `perf` | A performance improvement with no behaviour change | PATCH |
| `refactor` | Code change that neither fixes a bug nor adds a feature | none |
| `docs` | Documentation only | none |
| `test` | Adding or fixing tests | none |
| `style` | Formatting, whitespace; no code meaning changes | none |
| `build` | Build system or dependencies | none |
| `ci` | CI configuration | none |
| `chore` | Other maintenance that does not touch source or tests | none |
| `revert` | Reverts an earlier commit | depends on the reverted commit |

Any type with `!` after the type/scope, or with a `BREAKING CHANGE:` footer, is a MAJOR bump.

### Mapping commits to versions

| Commit | Bump |
| --- | --- |
| `fix: ...` | PATCH |
| `feat: ...` | MINOR |
| `feat!: ...`, `fix!: ...`, or any commit with a `BREAKING CHANGE:` footer | MAJOR |

The highest bump among the commits since the last release wins. Starting from `1.4.2`:

```text
fix(orders): round totals to two decimals
docs: describe the export endpoint
feat(reports): add weekly attendance report
fix(auth): reject expired refresh tokens
→ next version: 1.5.0  (one feat, so MINOR)
```

## Keep messages short

**Rule: a commit message is one short subject line.** It says what changed; the diff shows how. A reader scanning `git log --oneline` or a generated changelog should understand each line at a glance.

- Subject line under about 72 characters.
- Imperative mood, lowercase after the colon, no trailing period.
- One logical change per commit. If the subject needs "and", it is probably two commits.
- A body is added only when the *why* is not obvious from the subject and the diff (a workaround, a non-obvious decision, a link to an incident). Keep it to a few lines.
- Footers are used only for `BREAKING CHANGE:` and issue references (`Refs: #123`). No other boilerplate lines.

Good:

```text
feat(auth): add refresh token rotation
fix(orders): prevent double charge on retry
perf(reports): replace N+1 with a single join query
refactor(lessons): extract attendance calculation
docs(api): document idempotency key header
build(deps): bump spring boot to 3.4.1
```

Breaking change, with a short body because the impact is not obvious:

```text
feat(api)!: return problem details for validation errors

Clients that parsed the old error envelope must switch to RFC 9457.
```

Or with a footer:

```text
refactor(events): rename LessonClosed payload fields

BREAKING CHANGE: lessonId is now id; consumers must update their mapping.
```

Bad:

```text
❌ fixed stuff
❌ WIP
❌ Update OrderService.java
❌ feat: Added new feature for reports and also fixed the login bug and cleaned up some code.
```

## Automating the version from commits

Because commit types map to version bumps, the version and changelog are generated, not typed by hand. A typical flow:

```mermaid
flowchart LR
  PR["Pull request"] -->|"commitlint checks the title"| MN["main branch"]
  MN --> RT["release-please / semantic-release:<br/>highest bump, changelog"]
  RT --> TG["tag vX.Y.Z"]
  TG --> D["build and deploy the image vX.Y.Z"]
```

1. **Check every commit message in CI.** A commit linter (for example commitlint with the conventional config) fails the pull request if a message does not follow the format. With squash merges, the pull request title is the commit message, so the title is checked.
2. **Compute the next version on the main branch.** A release tool (for example release-please or semantic-release) reads the commits since the last tag, picks the highest bump, updates the changelog and creates the tag `vX.Y.Z`.
3. **Build and deploy that tag.** The image is tagged with the same version, so what runs in each environment is traceable to a commit.

```yaml
# .github/workflows/release.yml
name: release
on:
  push:
    branches: [main]
permissions:
  contents: write
  pull-requests: write
jobs:
  release-please:
    runs-on: ubuntu-latest
    steps:
      - uses: googleapis/release-please-action@v4
        with:
          release-type: simple
```

```js
// commitlint.config.js
export default { extends: ['@commitlint/config-conventional'] };
```

Pre-releases (`2.0.0-rc.1`) are cut from a release branch or a manual workflow when a MAJOR version needs testing in uat before it becomes final. The build number or commit SHA goes into the `+build` suffix, never into the core.

## Related

- [../api/rest/rest-api-design.md](../api/rest/rest-api-design.md): API versioning and what is a breaking change for an HTTP contract
- [../backend/configuration-and-deployment.md](../backend/configuration-and-deployment.md): environments, deploys and backward-compatible migrations
