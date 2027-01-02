# Cybersecurity Monitoring Reports (`docs/cybersecurity/`)

This folder holds the dated Markdown cybersecurity reports rendered automatically at:

- **`/cybersecurity`** — Calm, plain-English security overview for everyday `isiform` users, showing live trust metrics from the newest report and a chronological archive of monthly checks.
- **`/cybersecurity/<date>`** (for example, `/cybersecurity/2027-01-02`) — Full detailed report rendered directly from `docs/cybersecurity/<date>.md`.

> These pages are intentionally kept **outside** `public/sitemap.xml` and are **not linked** from the main landing page, with `noindex, nofollow` headers applied so detailed security updates remain accessible via direct link without cluttering search listings.

## How to Publish a New Monthly Report (~30 Minutes)

1. Run the routine monthly checks:
   ```bash
   npm audit --omit=dev --audit-level=moderate
   npm test
   npm run lint:rules
   ```
2. Spot-check live security headers on `isiform.dev`, Cloudflare WAF / R2 / Resend / Firestore telemetry, and open vulnerability SLAs (`Critical: 24h`, `High: 7d`, `Medium: 30d`, `Low: 90d`).
3. Create a new dated Markdown file in this directory named `YYYY-MM-DD.md` (for example, `docs/cybersecurity/2027-02-01.md`) using the YAML frontmatter structure from [`2027-01-02.md`](./2027-01-02.md).
4. **Responsible disclosure rule:** Never include weaponized exploit steps, live secrets, or unpatched attack payloads in published Markdown reports.
5. Run `npm run build` — Vite automatically discovers the new `.md` file and publishes `/cybersecurity/YYYY-MM-DD`.
