# APT (Arsh Prime Trading) — Netlify & Firebase Deployment Guide

Owner: **Haider Ali** (`alih81724@gmail.com`)  
APT uses **Firebase Firestore + Google Authentication** for live cloud persistence and includes a built-in **Google Sheets (.xlsx) Report Downloader** alongside optional live Google Sheets sync.

---

## Deploying to Netlify (100% Free, No Credit Card)

`netlify.toml` is already pre-configured with `npm run build`, `dist` publish directory, SPA fallback routing, PWA cache headers, and `Cross-Origin-Opener-Policy = "same-origin-allow-popups"` for Google popup sign-in.

### Option A: Connect GitHub to Netlify (Auto-Deploy)
1. Push this project to a GitHub repository under `alih81724@gmail.com`.
2. Sign in to **https://app.netlify.com/** and click **Add new site -> Import an existing project**.
3. Choose your repository — Netlify will automatically read `netlify.toml` (`Build command: npm run build`, `Publish directory: dist`).
4. Click **Deploy site**.

### Option B: Direct Drag-and-Drop (Netlify Drop)
1. Run `npm install && npm run build` locally.
2. Open **https://app.netlify.com/drop** and drag & drop the generated `dist/` folder.

---

## Required One-Time Step: Allow Your Netlify URL in Firebase

After Netlify gives you your live URL (for example `https://apt-arsh-prime.netlify.app`):
1. Open **Firebase Console** (`gen-lang-client-0654018090`) -> **Authentication** -> **Settings** -> **Authorized domains**.
2. Click **Add domain** and paste your Netlify domain (e.g., `apt-arsh-prime.netlify.app` or your custom domain).
3. Now **Sign in with Google**, **Firebase Firestore sync**, and **Google Sheets link/download** will work on your live Netlify URL!

---

## Installing APT as a Mobile App (PWA)

Once your app is live on Netlify:
- **Android (Chrome)**: Open your Netlify URL -> tap **Install App** in the top bar (or Chrome menu -> *Install app*).
- **iPhone (Safari)**: Open your Netlify URL -> tap **Share** -> **Add to Home Screen**.
