# isiform Open-Source Roadmap & Contribution Timeline

Welcome to the public roadmap and contribution ledger for **[isiform](https://isiform.dev)** — an open-source, document-first form builder maintained by **Malim AI Labs Social Enterprise** and the open-source community.

- **User-Facing Updates Page:** [https://isiform.dev/roadmap](https://isiform.dev/roadmap) (clean Logspot-style timeline for form owners)
- **Machine-Readable XML Feed:** [https://isiform.dev/roadmap.xml](https://isiform.dev/roadmap.xml) (`public/roadmap.xml`)
- **Contribution Guide:** [`CONTRIBUTING.md`](CONTRIBUTING.md)

---

## Mandatory Contributor Rule (`main` Branch Policy)

> [!IMPORTANT]
> **Every commit or pull request merged into `main` MUST update `ROADMAP.md`.**
> Every new feature added, issue or bug solved, security improvement, UI polish, documentation update, or infrastructure change must be recorded below along with the **contributor handle** (`@username`) and **commit / issue / PR reference**.

### How Contributors Update This File

1. Prepend a new row at the **top** of [`## Contribution Timeline`](#contribution-timeline) (newest UTC date first, `YYYY-MM-DD`).
2. Pick a `Type`:
   - **Shown on the public `/roadmap` page for form owners** (write these in plain, friendly everyday language — no developer jargon!): `Feature`, `Fix`, `UI`, `Docs`, `Security`.
   - **Recorded in GitHub & `roadmap.xml` for open-source engineering transparency** (hidden from non-technical form owners on `/roadmap`): `Infra`.
3. Include your GitHub handle (`@your-handle`) and commit SHA or issue/PR (`#123`, `PR #124`).
4. Run `npm run sync:roadmap` (also run automatically by the Git `pre-commit` hook and `npm run build`) and verify with `npm test`.

```markdown
| 2026-12-24 | Feature | **Plain-English Title** — Short, friendly summary of how this helps form owners or respondents. | @your-github-handle | #123 |
```

---

## Planned Roadmap

| Status | Area | Milestone | Details | Champion / Contributor | Ref |
| --- | --- | --- | --- | --- | --- |
| In Progress | Sharing | Public Updates & Roadmap Page | A clean, simple timeline where form owners can follow new features, fixes, upcoming ideas, and contributors. | @al-the, @antigravity | main |
| Planned | Templates | Community Form Templates | A shared gallery of ready-to-use templates contributed by teachers, event hosts, and teams. | @al-the, Community Wanted | #roadmap-templates |
| Planned | Insights | Simple Visual Response Summaries | Easy-to-read charts so you can spot trends in survey and quiz responses at a glance. | Community Wanted | #roadmap-charts |
| Exploring | Offline | Fill Out Forms Offline | Let respondents complete forms even with spotty internet and automatically send answers once reconnected. | Community Wanted | #roadmap-offline |

---

## Contribution Timeline

| Date | Type | Feature or Issue Solved | Contributor | Ref |
| --- | --- | --- | --- | --- |
| 2027-01-02 | Security | **Platform Security Hardening & Privacy Defaults** — Upgraded end-to-end encryption to `E2EE_V3` with per-form binding, defaulted email receipts off on encrypted forms, strengthened OAuth 2.1, embed, webhook, and database access controls, enabled automated dependency checks, and kept the unlisted `/cybersecurity` summary brief and focused. | @al-the, @antigravity | main |
| 2027-01-02 | Infra | **Unlisted Cybersecurity Overview & Dated Markdown Reports** — Added unlisted `/cybersecurity` overview and `/cybersecurity/:date` Markdown report pages backed by `docs/cybersecurity/*.md`, excluded from `public/sitemap.xml` and landing page navigation with `noindex, nofollow` headers. | @al-the, @antigravity | main |
| 2027-01-02 | Docs | **Live Petition Guide & Visual Overview** — Updated `README.md` and `GUIDE.md` with an illustrated diagram (`docs/images/live-petition-counter.svg`) and step-by-step walkthrough covering Settings setup, desired targets vs. Infinity (`♾️`), desktop top placement, and compact mobile view. | @al-the, @antigravity | main |
| 2027-01-02 | UI | **Borderless Live Petition Bar & Compact Mobile Header** — Removed the outer card border on live petition forms so the bar blends seamlessly above the sheet, and simplified the mobile layout into a compact two-line counter and animated prismatic bar. | @al-the, @antigravity | main |
| 2027-01-02 | UI | **Transparent Top-Mounted Live Petition Bar** — Positioned the live petition counter bar cleanly above the form sheet with a transparent card finish on published forms while keeping the in-sheet preview layout intact. | @al-the, @antigravity | main |
| 2027-01-02 | Feature | **Live Petition Counter Bar** — Form creators can now turn on a live petition mode in Settings to show respondents an animated prismatic submission counter bar on Preview and published forms, tracking progress toward either a custom target goal or an open-ended infinity (♾️) target in real time. | @al-the, @antigravity | main |
| 2027-01-02 | Feature | **Desktop Center & Left Alignment for Text, Images & Videos** — Form creators on desktop can now center or left-align titles, headings, paragraphs, captions, and embedded images or videos across the form page—using the alignment buttons right after the link icon when highlighting text, or directly on image and video controls. | @al-the, @antigravity | main |
| 2026-12-27 | UI | **Cleaner Google Gemini & MCP AI Settings** — Simplified Settings → AI Assistant for everyday form makers with a clear Connected AI card that refreshes automatically when Gemini is linked, a friendly 3-step Gemini guide, a collapsible Standard MCP Server & Developer Options section, and removal of unused ChatGPT and Claude setup clutter. | @al-the, @antigravity | main |
| 2026-12-27 | Fix | **Reliable Gemini & AI Connector Authorization** — Fixed authorization and approval network errors when connecting custom AI assistants like Gemini by sending consent parameters safely in the request body, buffering edge proxy request bodies with automatic retries, preserving long provider state tokens, and supporting both PKCE and confidential OAuth clients. | @al-the, @antigravity | main |
| 2026-12-27 | Fix | **Reliable App Startup & Published Form Access** — Fixed a startup error that caused deployed pages and published form links to show a blank screen when static client config was omitted from public builds, adding safe runtime config loading so published forms and the studio always load cleanly. | @al-the, @antigravity | main |
| 2026-12-27 | Infra | **Open-Source Repo Hardening & Private Backend Origin** — Removed `.firebaserc`, switched Firebase config to environment variables with local fallback, added `.gitignore` rules for local project configs, and ensured internal hosting origins are never leaked in OAuth/API responses or AI Settings while keeping deployment to the single `API_ORIGIN` secret. | @al-the, @antigravity | main |
| 2026-12-26 | Feature | **Seamless One-Click AI Connections for Gemini, ChatGPT & Claude** — Added standard secure sign-in for AI assistants so you can connect Gemini Connected Apps, OpenAI/Codex, and Claude directly from their custom connector settings, approve exact permissions on a clean consent screen, and disconnect any assistant anytime in Settings. | @al-the, @antigravity | main |
| 2026-12-26 | UI | **Subtle Desktop Published Counter & Cleaner Sidebar Link** — Replaced the bottom-right counter sphere on the home page with quiet desktop-only text showing total forms published since launch, and removed the extra external-link icon next to Reach your respondents in the workspace sidebar. | @al-the, @antigravity | main |
| 2026-12-26 | Feature | **Email Alerts to Form Owners on New Responses** — Added an option in Settings to send form owners a clean email alert at their sign-in email address whenever a new response arrives, featuring the official isiform logo, form title, and receipt number while keeping individual respondent answers private inside your workspace. | @al-the, @antigravity | main |
| 2026-12-25 | Feature | **Transparent Background Option for Embedded Forms** — Added a simple toggle in the Share tab so you can embed forms with either a transparent background that blends into your website or the classic porcelain card, while keeping the Made with isiform trademark. | @al-the, @antigravity | main |
| 2026-12-25 | Docs | **Terms of Use, Fair Usage & Malaysian Compliance Policy** — Added `TERMS.md` (linked from `README.md`) outlining fair shared-resource use, Malaysian legal compliance (including PDPA 2010 and the 2024 Amendment), open-source and encrypted-key disclaimers, responsible vulnerability reporting, and how **isiform Services** supports respondent outreach and ecosystem sustainability. | @al-the | main |
| 2026-12-25 | Fix | **Header Navigation Flow Fix** — Placed the Share tab directly after Responses in the center navigation flow, keeping all form view tabs together while reserving the right header zone for Save and Publish actions. | @al-the | main |
| 2026-12-25 | Feature | **Live Browser Response Notifications** — Form creators can now turn on instant browser notifications to get alerted the moment a new respondent submission arrives, with one-click navigation directly to the response in your workspace. | @al-the | main |
| 2026-12-25 | UI | **Purpose-Grouped Desktop Header Navigation** — Reorganized the desktop workspace top bar by purpose: form views (Draft, Preview, Settings, Responses) are centered for easy navigation, and primary form actions (Save, Share, Publish) sit neatly on the right with balanced spacing. | @al-the | main |
| 2026-12-25 | Security | **Zero-Knowledge Encrypted File Uploads** — Files uploaded on end-to-end encrypted forms are now locked inside the respondent's browser before upload and stored anonymously with hidden filenames and file types, so neither our servers nor storage ever see the key or original file. Form owners decrypt files locally on click to preview images and PDFs safely or download the original copy. | @al-the | main |
| 2026-12-25 | Docs | **Updated README & User Guide** — Refreshed `README.md` and `GUIDE.md` to document multi-workspace management, sidebar Suspend/Resume, independent form duplication, Reach your respondents, and desktop-only undo/redo and layout formatting shortcuts. | @al-the | main |
| 2026-12-25 | UI | **Reach Your Respondents Link in Workspace Sidebar** — Renamed the sidebar services shortcut to Reach your respondents (`isiform.malim.my/services`) for clearer respondent outreach access. | @al-the | main |
| 2026-12-25 | Fix | **Reliable Sidebar Suspend/Resume & Independent Form Duplication** — Fixed the sidebar unpublish token error by switching live forms to a direct Suspend/Resume toggle, and fixed form duplication so saved drafts and published forms always create a separate new draft copy. | @al-the | main |
| 2026-12-25 | UI | **Multi-Workspace Sidebar, Form Actions Menu & Desktop Layout Formatting** — Added Notion-style multiple workspaces (create, rename, delete) with a cleaner switcher, replaced the sidebar bin icon with a three-dot actions menu (publish/suspend, duplicate, delete), and enabled desktop-only undo/redo plus bold, italic, underline, and hyperlink formatting on layout text blocks. | @al-the | main |
| 2026-12-25 | UI | **Request for Services Link in Workspace Sidebar** — Replaced the sidebar roadmap shortcut with a direct Request for services link to `isiform.malim.my/services`, while keeping Roadmap accessible from the home page footer. | @al-the | main |
| 2026-12-24 | Security | **Published-Form Security Disclaimer** — Added a clear footer disclaimer to published forms explaining data sharing with form owners, isiform's responsibility limits, and password safety. | @al-the | [1be5325](https://github.com/al-the/isiform/commit/1be5325) |
| 2026-12-24 | Infra | **Reorganized Planned Roadmap Milestones** — Updated the roadmap XML milestone numbering and removed the unavailable planned language milestone. | @al-the | [5f1cbcb](https://github.com/al-the/isiform/commit/5f1cbcb) |
| 2026-12-24 | UI | **Fanned Sample Form Cards on the Home Page** — Added interactive Visual Science Quiz and Satisfaction Survey preview cards alongside Event RSVP, fanned like a card deck on desktop and auto-switching smoothly on mobile so you can open any template in one click and added TM on logo. | @al-the | main |
| 2026-12-24 | Fix | **Direct YouTube Video Links in Video Embeds** — Fixed YouTube video embeds showing Error 153 so form creators can paste any standard YouTube link directly without needing HTML embed code. | @al-the, @antigravity | main |
| 2026-12-24 | Docs | **Clearer End-to-End Encryption Guide Heading** — Simplified the E2EE guide heading so it is shorter and easier to scan. | @al-the | [d4623d6](https://github.com/al-the/isiform/commit/d4623d6) |
| 2026-12-24 | UI | **Roadmap Page Brand Lockup** — Added the `favicon.ico × isiform` header lockup on the `/roadmap` updates page. | @al-the, @antigravity | main |
| 2026-12-24 | Feature | **Public Updates & Roadmap Timeline** — Added a simple `/roadmap` page so form owners can follow new features, fixes, upcoming ideas, and the contributors behind them. | @al-the, @antigravity | main |
| 2026-12-24 | Infra | **Automated `ROADMAP.md` & `roadmap.xml` Commit Enforcement** — Added isomorphic parser, XML feed generator, Git `pre-commit` hook, PR checklist, and GitHub Actions CI gate requiring `ROADMAP.md` updates on `main`. | @al-the, @antigravity | main |
| 2026-12-24 | Feature | **Rich Previews When Sharing Form Links** — Sharing a published form link on WhatsApp, Telegram, Slack, X, or email now automatically displays your form's title and introduction card. | @antigravity, @al-the | [935fc38](https://github.com/al-the/isiform/commit/935fc38), [ed17206](https://github.com/al-the/isiform/commit/ed17206), [cf42002](https://github.com/al-the/isiform/commit/cf42002) |
| 2026-12-24 | Infra | **Backend Origin Secret & Platform User Counter** — Required `API_ORIGIN` environment secret in the edge Worker proxy and added `totalUsers` aggregation in `_meta/stats`. | @al-the | [cd734f4](https://github.com/al-the/isiform/commit/cd734f4), [979360a](https://github.com/al-the/isiform/commit/979360a) |
| 2026-12-24 | Feature | **Automatic Email Receipts & Private Quiz Answers** — Respondents who enter their email address now automatically receive a clean copy of their submitted answers, and quiz answer keys stay hidden from respondents by default. | @al-the | [b318de6](https://github.com/al-the/isiform/commit/b318de6) |
| 2026-12-24 | Feature | **File Attachments Up to 10 MB** — Respondents can now upload documents, PDFs, and images up to 10 MB directly in your forms, with private one-click downloads for the form owner in the Responses tab. | @al-the | [ab2ddb2](https://github.com/al-the/isiform/commit/ab2ddb2), [10c1c04](https://github.com/al-the/isiform/commit/10c1c04), [298ff87](https://github.com/al-the/isiform/commit/298ff87) |
| 2026-12-24 | Fix | **Smoother Signatures on Phones & Tablets** — Fixed doubled lines when signing with a finger on touch screens and made handwritten signatures sharp and clear on mobile displays. | @al-the | [5cd7f54](https://github.com/al-the/isiform/commit/5cd7f54) |
| 2026-12-23 | UI | **Streamlined Block Menu Without Unused Payment Block** — Simplified the `/` block menu so form creators only see ready-to-use free form blocks. | @antigravity | [6b9479d](https://github.com/al-the/isiform/commit/6b9479d) |
| 2026-12-23 | Infra | **Search Indexing, Sitemap & Asset Caching** — Added `robots.txt`, `sitemap.xml`, canonical `isiform.dev` redirect, and immutable asset cache headers. | @antigravity, @al-the | [814155f](https://github.com/al-the/isiform/commit/814155f), [8820e65](https://github.com/al-the/isiform/commit/8820e65) |
| 2026-12-23 | Feature | **Draft & Edit Forms with AI Assistants** — Connect ChatGPT, Gemini, or Claude from your form Settings to draft questions, update options, and publish forms from a simple conversation. | @antigravity | [ae30bea](https://github.com/al-the/isiform/commit/ae30bea), [eb8bc71](https://github.com/al-the/isiform/commit/eb8bc71), [2f50343](https://github.com/al-the/isiform/commit/2f50343) |
| 2026-12-23 | UI | **Cleaner Slash Menu, Draft Tab & Feedback Link** — Renamed the Build tab to Draft, polished the `/` block menu on small screens, added the custom favicon, and linked Feedback in the footer. | @al-the | [6044018](https://github.com/al-the/isiform/commit/6044018), [581227a](https://github.com/al-the/isiform/commit/581227a), [20482bb](https://github.com/al-the/isiform/commit/20482bb), [967354f](https://github.com/al-the/isiform/commit/967354f) |
| 2026-12-23 | Docs | **Everyday Guide to Private Encrypted Forms** — Rewrote the End-to-End Encryption guide in plain, teacher-friendly language so anyone can safely collect confidential responses. | @al-the | [7892b46](https://github.com/al-the/isiform/commit/7892b46) |
| 2026-12-23 | Feature | **Start Immediately with a Blank Form** — Opening the editor now starts you on a clean blank page instead of a pre-filled sample form, while templates remain one click away. | @al-the | [a46c9a3](https://github.com/al-the/isiform/commit/a46c9a3) |
| 2026-12-23 | Infra | **Cloudflare Edge Hosting & Open-Source Governance** — Configured `isiform.dev` Cloudflare Workers hosting, MIT open-source release files, and background published-form stats counters. | @al-the | [c7655d4](https://github.com/al-the/isiform/commit/c7655d4), [d8fd41e](https://github.com/al-the/isiform/commit/d8fd41e), [b35802a](https://github.com/al-the/isiform/commit/b35802a), [18e37e2](https://github.com/al-the/isiform/commit/18e37e2) |
| 2026-12-23 | Security | **Stronger Form Privacy & Protection** — Upgraded end-to-end encryption and spam protections to keep your forms and respondent answers safe by default. | @al-the | [99feadf](https://github.com/al-the/isiform/commit/99feadf) |
| 2026-12-23 | Feature | **isiform 1.0 Launch** — Launched isiform as a free, open-source form builder where creating a form feels as calm and simple as writing a document—complete with branching questions, repeatable tables, quizzes, user guide, and status receipts. | @al-the | [252f516](https://github.com/al-the/isiform/commit/252f516), [af85c49](https://github.com/al-the/isiform/commit/af85c49), [20a47d9](https://github.com/al-the/isiform/commit/20a47d9) |
