# Third origin: GCP Always Free e2-micro — LIVE (2026-11-30)

## Status

**Live.** `sonvudev-store` is a GCP Always Free `e2-micro` in `us-central1-a`, serving the shop through the edge Worker as the third origin alongside Fly and Render.

| Item | Value |
|---|---|
| GCP project | `system-build-sync-test` (ID `system-build-sync-test`) |
| Billing account | `billingAccounts/018CA7-B91F93-FC5404`, linked to the project |
| Budget | `sonvudev-zero-cost-guard`, **alerts only**, $1/month, 50/90/100% on Actual, email to billing admins |
| VM | `sonvudev-store`, `e2-micro`, Debian 12, 10 GB `pd-standard`, ephemeral external IP |
| External IP | `34.59.167.197` |
| Origin URL | **`http://gcp.sonvudev.com`** (DNS-only A record, grey cloud) |
| Container | `sonvudev-store`, built with `--build-arg GIT_COMMIT=<sha>`, `-p 80:3000`, `--env-file /opt/sonvudev/.env` |
| Auto-update | Two layers: GitHub `deploy-gcp` job on every main push (SSH + `deploy-latest.sh`), and root cron `*/30 * * * * /opt/sonvudev/deploy-latest.sh` as fallback |
| Firewall | `allow-http-sonvudev` (Cloudflare IPv4 ranges) + `allow-http-sonvudev-v6` (Cloudflare IPv6 ranges), both `tcp:80`, tag `sonvudev-origin` |
| Live health at setup | `ok:true`, commit `377b7480c006ab328df3dd1b1f908e031c8ba025` |

## Critical: use the hostname, not the IP

Adding `http://34.59.167.197` directly to the Worker `ORIGINS` made Cloudflare return **403 `error code: 1003`** to visitors. Cloudflare Workers cannot fetch a raw IP as an origin in this setup. The fix is the DNS-only record `gcp.sonvudev.com` → `34.59.167.197`; the Worker then fetches `http://gcp.sonvudev.com`.

Do **not** set the record to “Proxied” (orange cloud): that would send the Worker back to Cloudflare instead of the VM. Keep it **DNS only**.

## Current `ORIGINS` secret

```
https://sonvudev-store.fly.dev https://sonvudev-store.onrender.com http://gcp.sonvudev.com
```

Verified with cache-busting requests:

- `/` → `X-SVD-Origin: sonvudev-store.fly.dev`
- `/api/health` → `X-SVD-Origin: sonvudev-store.onrender.com`
- `/de/` → `X-SVD-Origin: gcp.sonvudev.com`

All three returned HTTP 200. Failover is three-way; when all origins are down the Worker still serves stale cache or the localized maintenance page.

## Why a third origin

Fly and Render already provide two-way failover. A third independent host lowers the chance that both free tiers are unavailable at once. Oracle Cloud Always Free was tried first; its card verification failed with the same VCB Visa that Fly/Render accepted, so GCP Free Tier was used instead.

## Free Tier limits that must not be exceeded

- **1 non-preemptible `e2-micro` VM**, only in `us-west1`, `us-central1`, or `us-east1`. Limits are by hours, combined across those regions.
- **30 GB-month** standard persistent disk. This VM uses 10 GB.
- **1 GB outbound data/month** from North America. Cloudflare edge caching keeps origin egress low.
- No GPU, extra disks, snapshots, reserved/static IP, or snapshots. Ephemeral external IP is free while the VM runs.
- Google can change the Free Tier with 30 days' notice.

## Cost checks

- Billing → Reports must show **$0** for the month.
- `gcloud compute instances list` → exactly one `e2-micro`.
- `gcloud compute disks list` → exactly one 10 GB `pd-standard` disk.
- An email from the $1 alerts-only budget means a resource outside Free Tier is running — stop and inspect, do not ignore.

## Auto-update detail

`deploy-latest.sh` lives on the VM, not in the repo. It:

0. `docker system prune -af --keep-storage 2GB` (plain `docker system prune -af` on older Docker; never `--volumes` — the app data volume lives there): the disk is 10 GB and every rebuild leaves a dangling image, which is how run `47533638780` died mid-build with `no space left on device`. The push job prunes before invoking this script too, a scheduled `gcp-prune` workflow prunes every six hours as a backstop, and dispatching that workflow also patches this script idempotently (backup taken, `bash -n` checked, then kept) — the cron fallback rebuilds through this line only. A build that dies after the merge step below leaves the checkout at `origin/main` with the old container still running, and this script then skips the rebuild on every later run because HEAD no longer differs — the next push is what forces a rebuild (seen 2026-12-05: the GCP origin kept serving the previous sponsor markup while Render and Fly served the new cards). Two guards were added 2026-12-06 (run `47654560816`, where the cron fallback and the CI push deploy raced the same builder cache and died with `unknown parent image ID`, and the retry went green in 6s on that skip): the script takes `flock /tmp/sonvudev-deploy.lock` first (exit 75 when another deploy/prune holds it — CI retries, cron skips), and a stale-container guard rewinds HEAD one step when the container's `GIT_COMMIT` lags `origin/main`, so the normal merge+rebuild path runs instead of skipping forever. The CI job additionally verifies the container `GIT_COMMIT` equals the pushed sha after deploying. Dispatch `gcp-prune.yml` (maintain job) to install or refresh these guards on the VM; the patcher is idempotent, backs up first and `bash -n`-checks before keeping.
1. `git fetch origin` in `/home/vutrungson94/sonvudev-store`;
2. compares `HEAD` with `origin/main`;
3. only when different, `git merge --ff-only`, rebuilds the image with `GIT_COMMIT=<sha>`, recreates the container, and appends to `/opt/sonvudev/deploy.log`.

There are **two layers** now:

1. **Push deploy** — `.github/workflows/checks.yml` has a `deploy-gcp` job after `checks`. It reads `GCP_SSH_KEY`, `GCP_VM_IP` and `GCP_VM_USER` from GitHub Secrets (no values in the repo), connects with plain `ssh`, and runs `sudo /opt/sonvudev/deploy-latest.sh`. The VM has a NOPASSWD sudoers entry limited to that one script. `deployed-site` waits for this job too.
2. **Cron fallback** — the VM's root cron still runs the same script every 30 minutes. If CI or the SSH key fails, GCP self-heals within 30 minutes.

The first attempt failed with `Permission denied (publickey)` because the generated SSH key accidentally had a literal `""` passphrase. It was regenerated with a real empty passphrase, the public key was replaced in `authorized_keys`, the GitHub secret was updated, and a rerun of `deploy-gcp` succeeded.

`GCP_HEALTH_URL` was **not** added: `auto-heal.yml` still covers only Fly and Render. The VM script covers GCP without a CI-side health probe.

## Recovery / stop condition

- If the VM is recreated, the external IP changes: update the DNS A record `gcp.sonvudev.com`, then re-run the container build, and re-check `ORIGINS`.
- If GCP billing or card verification fails again, remove `http://gcp.sonvudev.com` from `ORIGINS` and keep Fly + Render. They already satisfy the zero-cost goal.
- If visitors ever see `error code: 1003`, the raw IP is back in `ORIGINS` — replace it with the hostname immediately.
