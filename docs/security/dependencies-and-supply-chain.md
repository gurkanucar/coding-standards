# Dependencies and Supply Chain

🇬🇧 English | [🇹🇷 Türkçe](dependencies-and-supply-chain.tr.md)

Most of the code that runs in production was written by someone else: npm and pnpm packages, Go modules, Maven and Gradle artifacts, pub packages, GitHub Actions and Docker base images. Each of them runs with the same rights as your own code, and some of them run during install or in CI, where the secrets are. This doc covers the supply chain mistakes that real projects ship with most often and how to catch them in review and in CI. It applies to every stack we use: TypeScript (npm/pnpm), Go modules, Java (Maven/Gradle) and Flutter (pub).

## Quick checklist

- [ ] The lockfile is committed and CI installs with the frozen/locked mode of the package manager.
- [ ] Dependency install scripts are blocked by default and allowed only for reviewed packages.
- [ ] Every new dependency is checked (name, repository, maintainers, activity) before it is added.
- [ ] Dependabot or Renovate opens update PRs on a schedule for all ecosystems, including Actions and Docker.
- [ ] Audit runs in CI; findings are triaged and every exception has a reason and an expiry date.
- [ ] Third-party GitHub Actions are pinned to a full commit SHA and `GITHUB_TOKEN` permissions are minimal.
- [ ] `pull_request_target` never checks out or runs code from the pull request.
- [ ] Base images come from trusted publishers, are pinned (tag + digest) and scanned.
- [ ] Copied snippets (blogs, Stack Overflow, AI output) are reviewed like any other code.
- [ ] Deprecated and abandoned packages are replaced, not kept "because it works".

## 1. No lockfile, or CI ignores it

**Mistake:** The lockfile is in `.gitignore`, or CI runs a plain `npm install` / `pnpm install` that is allowed to rewrite it, so every build resolves versions again.

**Why it is dangerous:** Without a locked, hashed dependency tree, a build picks up whatever version the registry serves today. If a maintainer account is taken over and a malicious patch release is published, every unlocked build installs it automatically, including CI jobs that have deploy secrets. Builds also stop being reproducible: the image you tested is not the image you ship.

```yaml
# ❌ .github/workflows/ci.yml: lockfile may be ignored or rewritten
- run: npm install
- run: pnpm install --no-frozen-lockfile
```

```yaml
# ✅ install exactly what the committed lockfile says, fail if it is out of date
- run: npm ci
- run: pnpm install --frozen-lockfile
```

The same rule for each ecosystem:

| Ecosystem | Commit | Locked install / verification |
| --- | --- | --- |
| npm | `package-lock.json` | `npm ci` |
| pnpm | `pnpm-lock.yaml` | `pnpm install --frozen-lockfile` (default when CI is detected) |
| Go | `go.mod` + `go.sum` | `go mod download` + `go mod verify`; never set `GOFLAGS=-mod=mod`, `GONOSUMDB` or `GOSUMDB=off` in CI |
| Maven | `pom.xml` with exact versions | No version ranges, no `SNAPSHOT` in releases; enforce with `maven-enforcer-plugin` |
| Gradle | `gradle.lockfile` + `gradle/verification-metadata.xml` | Dependency locking (`--write-locks`) and dependency verification (`--write-verification-metadata sha256`) |
| pub (Flutter app) | `pubspec.lock` | `flutter pub get --enforce-lockfile` |

**How to catch it:** CI must fail when the lockfile is missing or out of date. Review any PR that touches only `package.json`, `go.mod` or `pubspec.yaml` without the matching lockfile change.

## 2. Letting dependency install scripts run unchecked

**Mistake:** Any package in the tree may run `preinstall` / `install` / `postinstall` scripts on every developer machine and CI runner.

**Why it is dangerous:** Install scripts are the most common way malicious packages act: they run before any of your code, with access to the file system, environment variables (`NPM_TOKEN`, cloud keys) and network. A single compromised transitive dependency is enough.

pnpm (v10 and later) does not run dependency build scripts unless they are approved. This repo approves only `esbuild`, in `pnpm-workspace.yaml`:

```yaml
# ❌ pnpm-workspace.yaml: approving everything brings back the old behaviour
dangerouslyAllowAllBuilds: true
```

```yaml
# ✅ pnpm-workspace.yaml: explicit allow-list, reviewed in PRs
allowBuilds:
  esbuild: true
strictDepBuilds: true  # fail the install when an unreviewed package wants to run a build script
```

Older pnpm versions use `onlyBuiltDependencies: [esbuild]` for the same purpose; `pnpm approve-builds` updates the list interactively. With npm, set `ignore-scripts=true` in `.npmrc` and run the few needed scripts explicitly. Go modules, Maven and pub have no install hooks, but Gradle and Maven plugins and Flutter build steps do run code at build time, so new plugins get the same review.

**How to catch it:** Treat any change to `allowBuilds` / `onlyBuiltDependencies` as a security-relevant diff and ask why the package needs a native build.

## 3. Adding unknown or typosquatted packages

**Mistake:** A package is added because its name looks right in a search result, a blog post or an AI suggestion, without checking who publishes it.

**Why it is dangerous:** Attackers publish packages with names one typo away from popular ones, or with names that an AI assistant tends to invent. A well-known npm case was `crossenv`, a typosquat of `cross-env` that sent the environment variables of the installing machine to the attacker. The same works for Go module paths (a lookalike GitHub user), Maven group IDs and pub packages.

```jsonc
// ❌ package.json: lookalike name, nobody checked the publisher
"devDependencies": { "crossenv": "^1.0.0" }
```

```jsonc
// ✅ the real package, verified on the registry page and its source repository
"devDependencies": { "cross-env": "^7.0.3" }
```

Before adding a dependency, check: the exact name, the linked source repository, who the maintainers are, how long it has existed, recent activity and whether the standard library or an existing dependency already does the job. pnpm's `minimumReleaseAge` setting (Renovate has the same option) refuses versions published only minutes ago, which gives the community time to spot a compromised release.

**How to catch it:** Every new direct dependency needs a one-line reason in the PR description. Reviewers open the registry page (npmjs.com, pkg.go.dev, central.sonatype.com, pub.dev), not just the diff.

## 4. Never updating dependencies

**Mistake:** Dependencies are updated only when something breaks, and there is no Dependabot or Renovate.

**Why it is dangerous:** Known vulnerabilities pile up and the upgrade gap grows until a security fix needs a major version jump that nobody has time for. When an actively exploited issue is published, you cannot patch quickly because ten other breaking upgrades are in the way.

```yaml
# ✅ .github/dependabot.yml: one block per ecosystem, grouped to keep PR noise low
version: 2
updates:
  - package-ecosystem: npm        # also covers pnpm
    directory: /
    schedule:
      interval: weekly
    groups:
      minor-and-patch:
        update-types: [minor, patch]
  - package-ecosystem: gomod
    directory: /
    schedule:
      interval: weekly
  - package-ecosystem: gradle     # or maven
    directory: /
    schedule:
      interval: weekly
  - package-ecosystem: pub
    directory: /
    schedule:
      interval: weekly
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
  - package-ecosystem: docker
    directory: /
    schedule:
      interval: weekly
```

Renovate is a good alternative when you need more control (auto-merge of patch updates with passing tests, schedules, `minimumReleaseAge`). Either tool is fine; having none is not.

**How to catch it:** Check that the repo has `.github/dependabot.yml` or a Renovate config. Update PRs older than a few weeks are a sign the process is not working.

## 5. Ignoring audit results, or drowning in audit noise

**Mistake:** Either no one runs an audit, or the audit job fails so often on irrelevant findings that it is set to `continue-on-error` and ignored.

**Why it is dangerous:** Both end the same way: a real, reachable vulnerability sits in production because it was hidden among a hundred dev-only findings.

Triage each finding with three questions: Is the package in the production tree or only in dev/build tooling? Is the vulnerable function reachable from our code? Is a fixed version available? Fix what is reachable in production first; record the rest with a reason and an expiry date instead of silencing it forever.

```yaml
# ❌ audit runs, fails, and nobody looks
- run: pnpm audit
  continue-on-error: true
```

```yaml
# ✅ fail on serious production findings; use reachability-aware tools where they exist
- run: pnpm audit --prod --audit-level high
- run: govulncheck ./...          # Go: reports only vulnerabilities your code actually calls
- run: osv-scanner scan source -r .  # lockfiles of npm, pnpm, Go, Maven, Gradle and pub
```

```toml
# ✅ osv-scanner.toml: an accepted risk is written down and expires
[[IgnoredVulns]]
id = "GHSA-xxxx-xxxx-xxxx"
ignoreUntil = 2027-03-01
reason = "Only used by the build-time image optimizer; not reachable at runtime"
```

For Java, OWASP Dependency-Check (Maven and Gradle plugins) or `osv-scanner` cover the dependency tree; for container images use Trivy (`trivy image`).

**How to catch it:** No `continue-on-error` on audit jobs. Every ignore entry has a reason and an expiry date and goes through review.

## 6. GitHub Actions pinned to mutable tags, with broad token permissions

**Mistake:** Third-party actions are referenced by a tag (`@v1`) or a branch (`@main`), and the workflow runs with the default or `write-all` `GITHUB_TOKEN` permissions.

**Why it is dangerous:** A tag can be moved to a different commit at any time. If the action's repository is compromised, the attacker moves the tag and your next run executes their code with your secrets and a token that can push to the repo or publish packages.

```yaml
# ❌ mutable reference and a token that can write everywhere
permissions: write-all
steps:
  - uses: some-org/setup-tool@v1
```

```yaml
# ✅ least privilege at the top, more only on the job that needs it
permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          persist-credentials: false   # do not leave the token in .git/config
      - uses: some-org/setup-tool@<full-40-char-commit-sha>  # v1.4.2
```

Pin third-party actions to a full commit SHA and keep the version in a comment; Dependabot and Renovate update both. Actions owned by GitHub (`actions/*`) are lower risk, but the same rule is the safer default. Set the repository's default workflow permissions to read-only in the settings.

**How to catch it:** Run `zizmor` or `actionlint` in CI. In review, any `uses:` without a SHA or any `write` permission needs a justification.

## 7. `pull_request_target` running untrusted code

**Mistake:** A workflow triggered by `pull_request_target` checks out the pull request's head and runs install, build or test scripts.

**Why it is dangerous:** `pull_request_target` runs in the context of the base repository, with secrets and a writable token, even for PRs from forks. Checking out the PR code and running it gives any outsider who opens a PR the ability to run code with those secrets.

```yaml
# ❌ fork code runs with repository secrets
on: pull_request_target
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          ref: ${{ github.event.pull_request.head.sha }}
      - run: pnpm install && pnpm test
```

```yaml
# ✅ build and test untrusted code with pull_request: no secrets, read-only token for forks
on: pull_request
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - run: pnpm install --frozen-lockfile && pnpm test
```

Use `pull_request_target` only for jobs that never touch PR code (labelling, commenting). Also never interpolate PR-controlled values such as `${{ github.event.pull_request.title }}` directly into `run:`; pass them through `env:`.

**How to catch it:** Search workflows for `pull_request_target` and `workflow_run`; `zizmor` flags both this and template injection.

## 8. Unpinned, unverified base images

**Mistake:** Dockerfiles use `latest`, a random community image or an image that is never rebuilt.

**Why it is dangerous:** `latest` changes under you, so builds are not reproducible and a broken or compromised upstream image goes straight to production. Unknown publishers can ship anything inside the image. Images that are never rebuilt keep old OS packages with known vulnerabilities.

```dockerfile
# ❌ moving tag, unknown publisher
FROM node:latest
FROM someuser/node-with-tools
```

```dockerfile
# ✅ official image, explicit version, pinned digest (Dependabot/Renovate update it)
FROM node:22-alpine@sha256:<digest> AS build
# ...
FROM gcr.io/distroless/nodejs22-debian12@sha256:<digest>
```

Prefer Docker Official Images, verified publishers or distroless images; use multi-stage builds so compilers and package managers do not ship. Rebuild regularly and scan with Trivy. See [Infrastructure and Deployment](infrastructure-and-deployment.md) for running containers safely.

**How to catch it:** Fail CI on `FROM ... :latest` or images without a digest; run `trivy image` on every built image.

## 9. Copying code and snippets without review

**Mistake:** Code from a blog, Stack Overflow, a gist or an AI assistant is pasted as-is, including disabled TLS checks, weak crypto or a real-looking key.

**Why it is dangerous:** Snippets are written to "make it work", not to be safe. Common examples are disabled certificate verification, `math/rand` for tokens, string-built SQL and hard-coded credentials. Once merged, the snippet looks like reviewed team code.

```go
// ❌ copied to "fix" a certificate error: accepts any server, MITM becomes trivial
client := &http.Client{Transport: &http.Transport{
	TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
}}
```

```go
// ✅ default verification; fix the real problem (missing CA, wrong hostname) instead
client := &http.Client{Timeout: 10 * time.Second}
```

**How to catch it:** Static analysis (`gosec`, Semgrep, SpotBugs with Find Security Bugs, ESLint security rules) flags most of these patterns; `gitleaks` catches pasted secrets (see [Secrets and Configuration](secrets-and-configuration.md)). Note the source of non-trivial copied code in a comment so its license and origin can be checked.

## 10. Depending on abandoned packages

**Mistake:** A package that is deprecated, archived or unmaintained for years stays in the tree because it still works.

**Why it is dangerous:** No one will publish a fix when a vulnerability is found, and abandoned package names or maintainer accounts can be taken over. You end up forking under pressure during an incident.

```jsonc
// ❌ "request" has been deprecated for years
"dependencies": { "request": "^2.88.2" }
```

```ts
// ✅ use the platform: Node 18+ ships fetch
const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
```

Signals to watch: deprecation warnings at install, `pnpm outdated`, `go list -m -u all` (shows deprecated modules), `dart pub outdated` (shows discontinued packages), an archived repository, and a low OpenSSF Scorecard. Prefer the standard library or a well-maintained alternative.

**How to catch it:** Review deprecation warnings in CI output; once a quarter, list direct dependencies with no release in the last couple of years and decide to replace, fork or accept each.

## References

- [OWASP Top 10: A06:2021 Vulnerable and Outdated Components](https://owasp.org/Top10/A06_2021-Vulnerable_and_Outdated_Components/)
- [OWASP Vulnerable Dependency Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Vulnerable_Dependency_Management_Cheat_Sheet.html)
- [OWASP NPM Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/NPM_Security_Cheat_Sheet.html)
- [OWASP CI/CD Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/CI_CD_Security_Cheat_Sheet.html)
- [GitHub Docs: Security hardening for GitHub Actions](https://docs.github.com/en/actions/security-guides/security-hardening-for-github-actions)
- [GitHub Docs: Dependabot](https://docs.github.com/en/code-security/dependabot)
- [pnpm settings](https://pnpm.io/settings)
- [Go: Module authentication](https://go.dev/ref/mod#authenticating) and [Go vulnerability management](https://go.dev/doc/security/vuln/)
- [Gradle: Dependency verification](https://docs.gradle.org/current/userguide/dependency_verification.html)
- [Dart: pub get](https://dart.dev/tools/pub/cmd/pub-get)
- [OSV-Scanner](https://google.github.io/osv-scanner/)
- [OpenSSF Scorecard](https://scorecard.dev/)
