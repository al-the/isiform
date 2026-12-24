# Deploying isiform on Cloudflare Pages (with Firebase Backend)

This setup hosts the **isiform** frontend and `/api/*` proxy on **Cloudflare Pages** (using your custom domain `isiform.dev`) while keeping **Firebase Auth + Cloud Firestore + Cloud Run API** as the backend.

## Architecture

- **Frontend (`dist/`)**: Built by Vite and served globally from Cloudflare Pages with SPA fallback (`public/_redirects`) and security headers/CSP (`public/_headers`).
- **API Proxy (`functions/api/[[path]].js`)**: Proxies `/api/*` requests from `isiform.dev` to your backend origin (`API_ORIGIN` secret), forwarding `Authorization`, method, body, and `CF-Connecting-IP`.
- **Backend**: Firebase Authentication (Google Sign-In), Cloud Firestore (`isiform-db`), and Express API (`server.js` on Cloud Run).

> `isiform.dev` and `www.isiform.dev` are already added to **Firebase Auth → Authorized domains**, so Google Sign-In popups work out of the box.

---

## Option 1: Deploy via Cloudflare Workers Builds (Recommended)

`wrangler.jsonc` and `worker/index.js` are preconfigured for **Workers with Static Assets** (`dist/` + SPA fallback + `/api/*` proxy to your backend):

1. Go to **Cloudflare Dashboard → Workers & Pages → Create → Connect to Git**.
2. Select **`al-the/isiform`**.
3. Use these settings:
   - **Project name:** `isiform`
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
   - **Preview command:** `npx wrangler preview`
4. Under **Settings → Variables & Secrets**, add **`API_ORIGIN`** as a **Secret** set to your backend URL (e.g. `https://<your-backend-service>.run.app`).
5. Click **Deploy**.
6. Once deployed, go to your Worker's **Settings → Domains & Routes → Add → Custom Domain**:
   - Add **`isiform.dev`**
   - Add **`www.isiform.dev`**
7. Under **SSL/TLS → Overview** for the `isiform.dev` zone, set mode to **Full (strict)**.

---

## Option 2: Deploy via Cloudflare Pages (Legacy Git Integration)

1. Go to **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Select the repository **`al-the/isiform`**.
3. Configure the build settings:
   - **Production branch:** `main`
   - **Framework preset:** `Vite` (or `None`)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Under **Settings → Environment variables**, add:
   - `API_ORIGIN` = `https://<your-backend-service>.run.app` (as an encrypted secret).
5. Click **Save and Deploy**.
6. Once deployed, go to your Pages project → **Custom domains → Set up a custom domain**:
   - Add **`isiform.dev`**
   - Add **`www.isiform.dev`**
   Cloudflare automatically creates the DNS records and SSL certificates.
7. Under **SSL/TLS → Overview** for the `isiform.dev` zone, set the encryption mode to **Full (strict)**.

---

## Option 2: Deploy via Wrangler CLI

```bash
npm install
npm run build
npx wrangler pages deploy dist --project-name=isiform
```

---

## Verification Checklist

- [ ] `https://isiform.dev` loads the landing page and editor
- [ ] `https://isiform.dev/api/health` returns `{ "ok": true, ... }`
- [ ] Google Sign-In popup completes cleanly on `isiform.dev`
- [ ] Refreshing a deep link (e.g., `/r/<id>` or `/track/<id>`) serves the app (200)
- [ ] `/r/<id>` can be embedded inside an `<iframe>` on another site
- [ ] Non-`/r/*` pages send `X-Frame-Options: SAMEORIGIN` and `frame-ancestors 'self'`
