---
title: "Homelab Part 3: Nightly Encrypted Backups to Backblaze B2 with restic"
slug: 2027-01-01-mac-mini-homelab-restic-backblaze-b2-backups
description: My 2012 Mac mini homelab now backs itself up every night to Backblaze B2 with restic, for free. Here is the bucket setup, the systemd timer, the retention rules, a real restore test, the SQLite trap, and how Uptime Kuma tells my phone when a backup does not happen.
categories: ['homelab', 'linux', 'docker', 'self-hosted', 'backup']
coverImage: https://dalenguyen.me/assets/images/blog/mac-mini-2012-homelab-ubuntu-docker-pihole.png
profileImage: assets/images/dale-nguyen-avatar.webp
published: 2027-01-01T12:00:00.000Z
author: Dale Nguyen
draft: false
---

In [part 1](/blog/2026-12-30-mac-mini-2012-homelab-ubuntu-docker-pihole), I turned a late 2012 Mac mini into a home server with Ubuntu Server, Docker and Pi-hole. In [part 2](/blog/2026-12-31-mac-mini-homelab-tailscale-uptime-kuma-ntfy), I added Tailscale, auto power-on and phone alerts with Uptime Kuma and ntfy.

At the end of part 2, the weakest part of the setup was the 14-year-old SSD. If it dies, I lose every compose file, every `.env` password and the Uptime Kuma history. This post fixes that. The server now:

1. **Backs up `~/homelab` every night** to Backblaze B2, encrypted on the server before it leaves.
2. **Keeps 7 daily, 4 weekly and 6 monthly snapshots,** and deletes the rest.
3. **Tells my phone when a backup does not happen,** with an Uptime Kuma push monitor.

It costs nothing. The whole setup took about 45 minutes, and the restore test took 2.

As in parts 1 and 2, I used Claude Code. It wrote the systemd units and filled in the Uptime Kuma form in Chrome for me. I typed every key and password myself.

## What to back up

Everything for the homelab lives in one folder on the server:

```text
~/homelab/
├── pihole/        compose.yml, .env (admin password), etc-pihole/ (settings, lists)
└── uptime-kuma/   compose.yml, data/kuma.db (monitors, history, notification settings)
```

That is about 16 MiB. restic compresses it to about 4 MiB. The operating system is not in the backup. I can install Ubuntu again in 20 minutes. The settings in this folder took me two evenings.

## Why restic and Backblaze B2

[restic](https://restic.net/) is one program with no server and no web page to keep running. It encrypts the data on the Mac mini before it sends it, so the storage provider only ever sees encrypted blobs. It also only sends what changed since the last run.

[Backblaze B2](https://www.backblaze.com/cloud-storage) is cloud storage that restic can use directly. I picked it for three reasons:

- **The first 10 GB are free.** My backup uses less than 0.1% of that.
- **It has a Toronto region (`ca-east`),** so my data stays in Canada.
- **With no card on file, it stops, it does not bill.** If I go over the free limits, uploads fail. I prefer a failed backup that Kuma tells me about to a surprise bill.

When you sign up, pick **B2 Cloud Storage**, not **Computer Backup**. Computer Backup is a desktop app for Macs and PCs. Pick the region with care, because you cannot change it later.

## Step 1 - the bucket and a key that can only touch it

In the B2 web console:

1. **Buckets** → **Create a Bucket**. Give it a name that nobody else has, for example `homelab-restic-xxxx` with 4 random characters. Set **Files in Bucket** to **Private**. Leave encryption and Object Lock at their defaults.
2. Open the bucket's **Lifecycle Settings** and pick **Keep only the last version**.

The lifecycle setting needs a reason. When restic deletes old data, B2 does not delete it. It hides it and keeps it as an old version. Hidden files still count against your 10 GB. With "keep only the last version", B2 removes hidden files after one day.

Then make an application key:

1. **Application Keys** → **Add a New Application Key**.
2. Name `homelab-restic`. Allow access to **your new bucket only**. Type of access **Read and Write**. Leave **Allow List All Bucket Names** off and **Duration** empty, so the key does not expire.
3. B2 shows the **keyID** and the **applicationKey** one time. Put both in your password manager now.

If this key ever leaks, it can only touch this one bucket, and the data in it is encrypted anyway.

## Step 2 - restic on the server

I run restic as **root**. Some files in `~/homelab` belong to the Docker containers, and my normal user cannot read them.

```bash
sudo apt update && sudo apt install -y restic
sudo -i
```

Make the repository password. This is the key to the encryption. **If you lose it, nobody can open the backups,** not even Backblaze.

```bash
mkdir -p /etc/restic && chmod 700 /etc/restic
openssl rand -base64 32 > /etc/restic/password
chmod 600 /etc/restic/password
cat /etc/restic/password   # copy it into your password manager
```

Then a settings file with the B2 key. restic talks to B2 through its S3-compatible API, so the variable names say `AWS`:

```bash
# /etc/restic/env  (chmod 600, owner root)
AWS_ACCESS_KEY_ID=<keyID>
AWS_SECRET_ACCESS_KEY=<applicationKey>
RESTIC_REPOSITORY=s3:https://s3.ca-east-006.backblazeb2.com/homelab-restic-xxxx
RESTIC_PASSWORD_FILE=/etc/restic/password
```

The endpoint is on the bucket's card in the B2 console. Yours can be different from mine.

Load the file, create the repository and make the first backup:

```bash
chmod 600 /etc/restic/env
set -a; . /etc/restic/env; set +a
restic init
restic backup /home/dalenguyen/homelab && restic snapshots
```

```text
Files:          31 new,     0 changed,     0 unmodified
Dirs:           14 new,     0 changed,     0 unmodified
Added to the repository: 15.751 MiB (4.218 MiB stored)
snapshot f17fcfe5 saved
```

The first backup took one second.

## Step 3 - every night with a systemd timer

A systemd service runs the backup, and a timer starts the service. I prefer this to cron, because `journalctl` keeps the output and `systemctl list-timers` shows the next run.

```ini
# /etc/systemd/system/restic-backup.service
[Unit]
Description=restic backup of homelab to B2
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
EnvironmentFile=/etc/restic/env
Environment=HOME=/root
ExecStart=/usr/bin/restic backup /home/dalenguyen/homelab
ExecStart=/usr/bin/restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
```

```ini
# /etc/systemd/system/restic-backup.timer
[Unit]
Description=Nightly restic backup

[Timer]
OnCalendar=*-*-* 03:00
Persistent=true
RandomizedDelaySec=15m

[Install]
WantedBy=timers.target
```

Some of these lines need a reason:

- **`Type=oneshot` with two `ExecStart` lines:** systemd runs them in order and stops at the first one that fails. If the backup fails, `forget` does not run, so a failed night never deletes old snapshots.
- **`Environment=HOME=/root`:** a system service has no home folder by default. restic keeps a cache there, and without it every run is slower.
- **`Persistent=true`:** if the Mac mini is off at 3:00, the backup runs at the next boot.
- **`RandomizedDelaySec=15m`:** the start moves by up to 15 minutes. It does not matter for one server, but it is polite to the storage provider when many servers use 3:00.

Test the service by hand before you trust the timer:

```bash
systemctl daemon-reload
systemctl start restic-backup.service
journalctl -u restic-backup -n 15 --no-pager
systemctl enable --now restic-backup.timer
systemctl list-timers restic-backup.timer
```

### The time zone trap

`list-timers` said the next run was at `03:08 UTC`. Ubuntu Server uses UTC by default, so my "3 am" backup was really at 10 pm in Toronto. One command fixes it, and the logs then show local time too:

```bash
timedatectl set-timezone America/Toronto
systemctl restart restic-backup.timer
```

## How long are old backups kept?

`restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6` keeps the newest snapshot of each of the last 7 days, of the last 4 weeks and of the last 6 months. One snapshot can count for more than one rule. Everything else is deleted by `--prune`.

Move the slider to see which nightly snapshots survive:

<div data-chart="retention">Grid: which nightly snapshots restic keeps with --keep-daily 7 --keep-weekly 4 --keep-monthly 6, for 1 to 400 nights. After a few months, about 13 snapshots stay, and the oldest restore point is 4 to 5 months back. Enable JavaScript to view.</div>

Two things surprised me. First, the rules overlap: the newest snapshot is a daily, a weekly and a monthly at the same time, so I end up with about 13 snapshots, not 7 + 4 + 6 = 17. Second, the current month counts as one of the 6 months, so the oldest restore point is 4 to 5 months back, not 6. Both are fine for me: it is enough to find the day before I broke a setting. Add `--keep-yearly 1` if you want more.

Because restic stores each piece of data only once, 13 snapshots of a 16 MiB folder that hardly changes still use only a few MiB.

## Step 4 - test the restore

A backup that you never restored is only a hope. Restore the latest snapshot to a temporary folder and compare it with the real one:

```bash
restic restore latest --target /tmp/restore-test
diff -r /tmp/restore-test/home/dalenguyen/homelab /home/dalenguyen/homelab && echo "RESTORE OK"
rm -rf /tmp/restore-test
```

I did not get `RESTORE OK`. I got this:

```text
Binary files .../pihole/etc-pihole/pihole-FTL.db-shm and ... differ
Binary files .../pihole/etc-pihole/pihole-FTL.db-wal and ... differ
Binary files .../uptime-kuma/data/kuma.db-shm and ... differ
Binary files .../uptime-kuma/data/kuma.db-wal and ... differ
```

These are SQLite temporary files. Pi-hole and Uptime Kuma write to them every few seconds, so they changed between the backup and the `diff`. That part is expected. Every compose file, `.env` and setting matched.

But it showed a real problem.

### The SQLite trap

restic copies files one at a time. If Uptime Kuma writes to `kuma.db` while restic reads it, the copy can be a mix of old and new pages: a broken database. It may work in most backups and fail in the one you need.

The fix is to let SQLite make a clean copy first, with its own `.backup` command. That is safe while Kuma keeps writing:

```bash
apt install -y sqlite3
```

```ini
ExecStartPre=/usr/bin/sqlite3 /home/dalenguyen/homelab/uptime-kuma/data/kuma.db ".backup /home/dalenguyen/homelab/uptime-kuma/data/kuma-snapshot.db"
```

`kuma-snapshot.db` is in the backed-up folder, so restic picks it up. To restore Kuma, put the restored `data` folder in place, then:

```bash
cd ~/homelab/uptime-kuma
docker compose stop
sudo rm -f data/kuma.db-wal data/kuma.db-shm
sudo cp data/kuma-snapshot.db data/kuma.db
docker compose start
```

Do not skip the `rm`. The backup also holds the `-wal` file from the live database. If it stays next to the restored `kuma.db`, SQLite can replay it into the clean copy when Kuma starts, and you are back to a mixed database.

I did not do this for Pi-hole. Its database, `pihole-FTL.db`, is only the query history. If that copy breaks, I lose some old log lines, not settings.

## Step 5 - an alert when the backup does not run

Backups fail quietly. The B2 key expires, the disk fills up, the Mac mini is off for a weekend, and you find out on the day you need a restore.

Uptime Kuma from part 2 can watch for this with a **Push** monitor. Most monitors go out and check something. A push monitor waits for a call, and if the call does not come in time, it goes down and ntfy sends the alert to my phone.

In Uptime Kuma, **Add New Monitor**:

| Setting | Value |
|---|---|
| Monitor Type | Push |
| Friendly Name | restic backup |
| Heartbeat Interval | `90000` seconds (25 hours) |
| Retries | `0` |
| Notifications | ntfy, from part 2 |

Kuma shows a push URL. Add it to the service as the last line:

```ini
ExecStartPost=/usr/bin/curl -fsS -m 10 --retry 3 "http://localhost:3001/api/push/<token>?status=up&msg=OK&ping="
```

Change the host in the URL to `localhost:3001`, because the call comes from the server itself. Keep the token private.

Two details make this work:

- **`ExecStartPost` runs only if every `ExecStart` worked.** A failed backup or prune never sends the push.
- **25 hours, not 24.** The timer moves the start by up to 15 minutes, and a backup takes some time. One hour of space stops false alerts.

The full service file:

```ini
[Service]
Type=oneshot
EnvironmentFile=/etc/restic/env
Environment=HOME=/root
ExecStartPre=/usr/bin/sqlite3 /home/dalenguyen/homelab/uptime-kuma/data/kuma.db ".backup /home/dalenguyen/homelab/uptime-kuma/data/kuma-snapshot.db"
ExecStart=/usr/bin/restic backup /home/dalenguyen/homelab
ExecStart=/usr/bin/restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
ExecStartPost=/usr/bin/curl -fsS -m 10 --retry 3 "http://localhost:3001/api/push/<token>?status=up&msg=OK&ping="
```

After `systemctl daemon-reload && systemctl start restic-backup.service`, the journal ended with `{"ok":true}` and the monitor turned green.

Pick a night below and run it. See which steps run, and whether my phone finds out:

<div data-chart="backup-run">Step list: on a good night, the Kuma database copy, the backup, the prune and the push all run, and the Kuma monitor stays up. If B2 cannot be reached, the backup fails, prune and push are skipped, and about an hour later Kuma marks the monitor down and ntfy alerts the phone. The restore test shows that only SQLite temporary files differ. Enable JavaScript to view.</div>

One limit from part 2 is still true. Uptime Kuma runs on the same Mac mini. If the whole server is dead, Kuma cannot send the "backup missed" alert either. But the Pi-hole monitors stop too, and an empty phone is a sign in itself.

## Where it is now

| What | How |
|---|---|
| Ad blocking | Pi-hole, on every Tailscale device, at home and on cellular |
| Remote access | Tailscale, free plan, no open ports |
| Power cuts | `autopoweron.service` turns the Mac mini on again |
| Monitoring | Uptime Kuma, 5 monitors, ntfy alerts |
| Backups | restic to Backblaze B2 (Toronto), every night at 3:00, encrypted, 7/4/6 retention, restore tested |

If the SSD dies tonight, I need a new disk, an Ubuntu install, Docker, restic and two secrets from my password manager. Then `restic restore latest` and `docker compose up -d` in each folder, and the homelab is back.

What is left is the fun part: a dashboard to open everything from one page, and maybe an external disk for photos. [Part 4](/blog/2027-01-02-mac-mini-homelab-dashboard-pi-blink-cameras) adds the dashboard, on a Raspberry Pi screen, and private copies of my Blink camera clips.

If you missed them, [part 1](/blog/2026-12-30-mac-mini-2012-homelab-ubuntu-docker-pihole) covers Ubuntu, Docker and Pi-hole, and [part 2](/blog/2026-12-31-mac-mini-homelab-tailscale-uptime-kuma-ntfy) covers Tailscale, auto power-on and phone alerts.
