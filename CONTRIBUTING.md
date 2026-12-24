# Contributing to isiform

Thank you for your interest in contributing to **isiform**! We welcome bug reports, feature proposals, documentation improvements, accessibility enhancements, and pull requests.

Because isiform is an open-source ecosystem built in full view of the public, we maintain a live **Roadmap & Contribution Timeline** across three synchronized surfaces:
- **Web Ledger:** [https://isiform.dev/roadmap](https://isiform.dev/roadmap) (`src/components/RoadmapPage.jsx`)
- **GitHub Markdown (Single Source of Truth):** [`ROADMAP.md`](ROADMAP.md)
- **Machine-Readable XML Feed:** [`public/roadmap.xml`](public/roadmap.xml) (`https://isiform.dev/roadmap.xml`)

---

## Mandatory `ROADMAP.md` Update Rule

**Every commit or pull request merged into `main` MUST update [`ROADMAP.md`](ROADMAP.md) with your change and contributor handle (`@username`).**

1. Open [`ROADMAP.md`](ROADMAP.md) and prepend (or update) a row at the **top** of the `## Contribution Timeline` table (newest UTC date first):
   ```markdown
   | 2026-12-24 | Feature | **Plain-English Title** — Short, friendly explanation for normal form owners (no code or developer jargon). | @your-github-handle | #issue-or-pr |
   ```
   - **Write for form owners, not developers:** Explain what everyday users can now do or what annoyance was fixed—never dump variable names, internal endpoints, or raw technical commit messages.
   - Allowed `Type` values: `Feature`, `Fix`, `Security`, `UI`, `Docs`, `Infra`.
   - If you are completing or proposing a roadmap item, update `## Planned Roadmap` as well.
2. Synchronize `public/roadmap.xml` and validate the schema:
   ```bash
   npm run sync:roadmap
   npm run check:roadmap
   ```
3. Stage both `ROADMAP.md` and `public/roadmap.xml` with your commit:
   ```bash
   git add ROADMAP.md public/roadmap.xml
   ```

> **Automated Enforcement:**
> - `npm install` automatically installs our local Git `pre-commit` hook (`scripts/git-hooks/pre-commit`), which blocks commits that forget to update `ROADMAP.md` and auto-syncs `public/roadmap.xml`.
> - GitHub Actions (`.github/workflows/roadmap-enforcement.yml`) runs on every push and pull request to `main` and fails CI if `ROADMAP.md` was not updated or if `public/roadmap.xml` is out of sync.

---

## Getting Started

1. Fork the repository and create a branch from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. Install dependencies (this also configures the Git `pre-commit` hook):
   ```bash
   npm install
   ```
3. Update [`ROADMAP.md`](ROADMAP.md), sync XML, run unit tests, and verify the production build before opening a pull request:
   ```bash
   npm run sync:roadmap
   npm test
   npm run build
   npm run lint:rules
   ```

## Engineering Guidelines

- **Keep `shared/engine.js` and `shared/roadmap.js` isomorphic**: Never import browser-only APIs (`window`, `document`) or Node-only built-ins into `shared/` so shared modules run identically in both the browser and Node.js.
- **Write tests for engine & schema changes**: Add unit test coverage in `shared/engine.test.js`, `shared/ai-plugin.test.js`, or `shared/roadmap.test.js` whenever adding block types, logic operators, validation rules, or roadmap behaviors.
- **Maintain accessibility & mobile ergonomics**: Ensure interactive controls support keyboard navigation and comfortable touch targets (`>= 40px`).
- **Protect user privacy**: Never log plaintext responses, private decryption keys, or credentials.
- **Keep pull requests focused**: Submit one logical change per PR with a clear description, screenshots for UI updates, and your [`ROADMAP.md`](ROADMAP.md) entry checked off in the PR template.

## License

By contributing to isiform, you agree that your contributions will be licensed under the [MIT License](LICENSE).
