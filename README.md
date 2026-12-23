# isiform

Minimalist document-first SaaS form builder combining **Tally's** flat 1D `blocks[]` document editing architecture with **FormSG's** high-trust capabilities, built on Firebase Authentication, Cloud Firestore Enterprise (`isiform-db`), and Google Cloud Run.

## Capabilities

- **Pure Minimalist WYSIWYG Document Canvas**: Clean white page (`Inter`), side-by-side multi-column editing, whisper-quiet hover left gutter (`+`, group vs `Alt`-click atomic `Trash`, `6-dot` block menu), collapsible 1-line logic/variable chips, and `/` floating command palette.
- **Flat 1D Block Stream (`shared/engine.js`)**: Uniform 5-key block envelope across Tally's 39 canonical block types plus FormSG `YES_NO` and `REPEATABLE_TABLE` blocks, `PAGE_BREAK` pagination, `@` answer piping, 21 conditional operators, 6 actions, and asymmetric validation timing.
- **FormSG High-Trust Features**:
  - **End-to-End Encrypted Storage Mode (`src/utils/e2ee.js`)**: Browser-generated `ECDH P-256` + `AES-256-GCM` keypair; respondents encrypt submissions client-side before upload, and authors unlock responses locally with their secret key.
  - **Repeatable Table & Yes/No Widgets**: Dynamic multi-row table inputs (`+ Add another row`) and binary segmented toggles.
  - **Prefilled & Locked URL Generator**: Pre-populate fields via `?prefill_<questionId>=value&lock_<questionId>=1` with tamper-proof read-only field locks.
  - **Official Submission Receipts & Status Tracker**: Every response issues a Reference ID (`sub_...`), downloadable `.txt` receipt, and non-PII status tracking page (`/track/:submissionId` with `Submitted`, `Under Review`, `Approved`, and `Action Required` workflow states).
