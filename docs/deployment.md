# Deploying Nora MedLink to the Contabo VPS

Every push to `main` runs the checks, builds two Docker images, pushes them to GitHub's registry (ghcr.io), and
updates the server over SSH. If the new version is not healthy within about 3 minutes, the previous one is put back.

```
GitHub push to main
  -> ci.yml (backend ruff + pytest, website eslint + tsc + build)
  -> build nora-api and nora-web images -> ghcr.io/<owner>/...
  -> SSH to the VPS -> docker compose pull + up -d -> health check -> (rollback if unhealthy)

VPS:  Caddy (HTTPS, ports 80/443) -> web (Next.js) -> api (FastAPI) -> db (PostgreSQL, not exposed)
```

Files: `Dockerfile` (website), `backend/Dockerfile` (API), `deploy/` (compose file, Caddyfile, server scripts),
`.github/workflows/ci.yml` and `deploy.yml`.

## One-time setup

### 1. DNS
Make two A records point at the VPS's IP: the website (`noramedlink.online`) and the API (`api.noramedlink.online`).
The mobile app calls the API address directly (it must be https). Caddy gets the certificates by itself, but only after
DNS is correct.

### 2. Prepare the server
On your computer, make a key just for deployments (no passphrase, used only by GitHub):

```
ssh-keygen -t ed25519 -f nora-deploy -C github-deploy
```

On the VPS as root (Ubuntu 22.04 or 24.04), run `deploy/server-setup.sh` with the **public** key
(`nora-deploy.pub`) as its argument. It installs Docker, creates the `deploy` user, opens only ports 22, 80 and 443,
adds 2 GB of swap and sets a nightly backup.

### 3. Create the server's settings
As the `deploy` user, copy `deploy/env.production.example` to `/opt/nora/.env`, fill it in (`openssl rand -hex 48`
for `JWT_SECRET_KEY`, `openssl rand -hex 24` for `POSTGRES_PASSWORD`) and run `chmod 600 /opt/nora/.env`.
Secrets live only here, never in GitHub or git.

### 4. GitHub settings
Repository > Settings > Secrets and variables > Actions:

| Kind | Name | Value |
|---|---|---|
| Secret | `VPS_HOST` | the VPS's IP address |
| Secret | `VPS_USER` | `deploy` (optional, this is the default) |
| Secret | `VPS_SSH_KEY` | the whole **private** key file `nora-deploy` |
| Secret | `VPS_KNOWN_HOSTS` | output of `ssh-keyscan -t ed25519 <VPS IP>`, checked against the server's own fingerprint |
| Secret | `VPS_PORT` | only if SSH is not on 22 |
| Variable | `WEB_DOMAIN`, `API_DOMAIN` | the two addresses (used for the check after a deploy) |

Also create an **Environment** named `production` (Settings > Environments). Adding yourself as a required reviewer
turns every deploy into a one-click approval.

### 5. First deploy
Run **Actions > Deploy > Run workflow** on `main`. After it succeeds, open the website. The API runs the database
migrations on start, so the empty database is ready by itself. The first start also downloads the OCR models (a few
minutes; `/health` shows `"models": "loading"` until then).

If the package is private, the server pulls it with the run's own short-lived token, so nothing else is needed.

## Day to day
- Merge to `main` to deploy. `dev` and pull requests only run the checks.
- Roll back by hand: on the server, put an older tag in `/opt/nora/.deploy.env` (`IMAGE_TAG=<12-character commit>`) and run
  `docker compose --env-file .env --env-file .deploy.env up -d`.
- Logs: `docker compose --env-file .env --env-file .deploy.env logs -f api`.
- Backups: `/opt/nora/backups` (database and uploaded reports, 14 days). Copy them off the server regularly.
  `deploy/backup.sh` has the restore command.

## Things to know
- **Data from your Neon or local database is not moved.** The VPS database starts empty. To bring data over, use
  `pg_dump` from the old database and `psql` into the `db` container.
- **BioBERT is off** (`BIOBERT_ENABLED=0`), as on Render; the fixed rules do the entity extraction.
- **One API worker.** Rate limit counters and the background workers (email, push, home visits) live in the process.
- **Push notifications** stay off until you set `PUSH_ENABLED=1` in `/opt/nora/.env` after the Firebase step in
  `docs/mobile-release.md`; then run the deploy again (or `docker compose up -d`).
- **Stripe webhook:** point it at the API: `https://<API_DOMAIN>/payments/stripe/webhook`.
- After a different `.env`, run `docker compose --env-file .env --env-file .deploy.env up -d` to apply it.

## Switching an existing hand-deployed server to automatic deploys
The server was first deployed by hand as `root` (images `local/nora-*:manual`, files in `/opt/nora` owned by root). To let
GitHub deploy as the `deploy` user without reinstalling anything (the full `server-setup.sh` also changes the firewall
and swap, which a running server does not need), as root on the server:
```
useradd --create-home --shell /bin/bash deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo "<contents of nora-deploy.pub>" > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys; chmod 600 /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /opt/nora
```
`.env` keeps its mode 600 and all its lines. The first automatic deploy remembers the hand-built images as "previous", so
a failed health check puts those back. A manual run of the Deploy workflow from `dev` does nothing (both jobs need `main`).
