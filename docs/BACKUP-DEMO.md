# Backup demo: run everything on the laptop (Cloudflare Tunnel)

Use this only if the VPS fails during the evaluation. Everything runs on the laptop, and Cloudflare Tunnel gives the
website a temporary public https address. Practise it once beforehand: it takes about 10 minutes the first time.

## Once, before the evaluation
1. Install the tunnel program: `winget install Cloudflare.cloudflared`, then close and reopen the terminal.
2. Build the website once: `npm run build` (in the project folder).
3. Check the root `.env` points at the database you want to show (local PostgreSQL with the demo data, or the
   Neon string in `DATABASE_URL`). Keep `DISABLE_PAID_SERVICES` empty.

## On the day (four terminals, project folder)
| Terminal | Command | Leave it open |
|---|---|---|
| 1 API | `cd backend` then `venv\Scripts\python -m uvicorn main:app --port 8000` | yes |
| 2 Website | `npm start` (production mode, port 3000) | yes |
| 3 Website tunnel | `cloudflared tunnel --url http://localhost:3000` | yes |
| 4 API tunnel (only to demo the phone app) | `cloudflared tunnel --url http://localhost:8000` | yes |

1. Wait for the API: `http://localhost:8000/health` shows `"models": "ready"` (about a minute).
2. Terminals 3 and 4 each print an address like `https://random-words.trycloudflare.com`. Open the first one: that is
   the live website. Sign in with a demo account.
3. Phone app: set `EXPO_PUBLIC_API_URL` to the **API tunnel** address (terminal 4) when starting the app
   (`cd mobile`, then `npx expo start`), or use the APK built for that address.

## Good to know
- The addresses change every time you restart a tunnel, so do not close terminals 3 and 4 during the demo.
- Use `npm start`, not `npm run dev`: the development server refuses requests that arrive through a tunnel.
- The website only needs `SERVER_API_URL=http://127.0.0.1:8000` (the default), so no change to `.env` is needed.
  Only Stripe return pages and links in emails use the public address (`FRONTEND_ORIGIN`); skip payments in this demo.
- The laptop must stay awake, plugged in and online. Turn off sleep for the demo.
- If the tunnel will not start, the website still works at `http://localhost:3000` on the laptop itself.
