# Deploying isiform on Cloudflare Workers / Pages (with Firebase Backend)

This setup hosts the **isiform** frontend, OAuth 2.1 discovery endpoints, and `/api/*` + `/oauth/*` proxy on **Cloudflare** (using your custom domain, e.g. `isiform.dev`) while keeping your backend URL private inside the single **`API_ORIGIN`** Cloudflare secret.

## Architecture

- **Frontend (`dist/`)**: Built by Vite and served globally from Cloudflare Workers Static Assets with SPA fallback and security headers/CSP.
- **Edge Worker (`worker/index.js` + `wrangler.jsonc`)**:
  - Serves `/.well-known/oauth-protected-resource*`, `/.well-known/oauth-authorization-server*`, and `/.well-known/openid-configuration` directly at the edge.
  - Proxies `/api/*` and `/oauth/register`, `/oauth/token`, `/oauth/revoke` to your private backend via the **`API_ORIGIN`** secret, forwarding `X-Isiform-Public-Origin` and rewriting any backend `Location` headers so your backend URL is never exposed.
- **Backend**: Firebase Authentication (Google Sign-In), Cloud Firestore, and Express API (`server.js`).

> Make sure your public domain (e.g. `isiform.dev`) is added under **Firebase Auth → Settings → Authorized domains** so Google Sign-In popups succeed.

---

## Option 1: Deploy via Cloudflare Workers Builds (Recommended)

`wrangler.jsonc` and `worker/index.js` are preconfigured for **Workers with Static Assets** (`dist/` + SPA fallback + `/api/*`, `/r/*`, `/.well-known/*`, `/oauth/*`):

1. Go to **Cloudflare Dashboard → Workers & Pages → Create → Connect to Git**.
2. Select **`al-the/isiform`**.
3. Use these settings:
   - **Project name:** `isiform`
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
   - **Preview command:** `npx wrangler preview`
4. Under **Settings → Variables & Secrets**, add **`API_ORIGIN`** as an encrypted **Secret** set to your backend URL (e.g. `https://<your-backend-service>.run.app`).
5. Click **Deploy**.
6. Under **Settings → Domains & Routes → Add → Custom Domain**, add **`isiform.dev`** and **`www.isiform.dev`**.
7. Under **SSL/TLS → Overview** for your zone, set mode to **Full (strict)**.

---

## Option 2: Deploy via Cloudflare Pages (Legacy Git Integration)

1. Go to **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Configure build settings:
   - **Production branch:** `main`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Under **Settings → Environment variables**, add **`API_ORIGIN`** as an encrypted secret.
4. Add your custom domain and enable **Full (strict)** SSL/TLS.

---

## Keeping Private Config Out of Public GitHub Repos

- Keep `API_ORIGIN` strictly in Cloudflare Secrets (never in code).
- `.gitignore` ignores `firebase-applet-config.json` and `.firebaserc` (templates are in `firebase-applet-config.example.json` and `.firebaserc.example`). If they were previously tracked in Git, untrack them without deleting your local files:
  ```bash
  git rm --cached firebase-applet-config.json .firebaserc
  ```

---

## Verification Checklist

- [ ] `https://isiform.dev` loads the landing page and editor
- [ ] `https://isiform.dev/api/health` returns `{ "ok": true, ... }`
- [ ] `https://isiform.dev/.well-known/oauth-protected-resource` returns `"resource": "https://isiform.dev/api/ai/mcp"`
- [ ] `https://isiform.dev/.well-known/oauth-authorization-server` returns `"issuer": "https://isiform.dev"`
- [ ] Google Sign-In popup completes cleanly on `isiform.dev`
- [ ] `/r/<id>` can be embedded inside an `<iframe>` on another site, while `/oauth/authorize` sends `X-Frame-Options: DENY`
