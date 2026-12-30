---
title: "Homelab Part 2: Tailscale, Auto Power-On and Phone Alerts for a 2012 Mac mini"
slug: 2026-12-31-mac-mini-homelab-tailscale-uptime-kuma-ntfy
description: My 2012 Mac mini homelab now starts by itself after a power cut, blocks ads on my phone over cellular with Tailscale and Pi-hole, and sends an alert to my phone when something goes down. Here is the setup, the Tailscale billing trap, and why every device in Pi-hole looked the same.
categories: ['homelab', 'linux', 'docker', 'self-hosted', 'tailscale']
coverImage: https://dalenguyen.me/assets/images/blog/mac-mini-2012-homelab-ubuntu-docker-pihole.png
profileImage: assets/images/dale-nguyen-avatar.webp
published: 2026-12-31T12:00:00.000Z
author: Dale Nguyen
draft: false
---

In [part 1](/blog/2026-12-30-mac-mini-2012-homelab-ubuntu-docker-pihole), I turned a late 2012 Mac mini into a home server with Ubuntu Server, Docker and Pi-hole. At the end it worked, but only at home, and only while nobody pulled the plug.

This post fixes that. The server now:

1. **Starts by itself after a power cut.**
2. **Is reachable from anywhere** with Tailscale, without opening a port on my router.
3. **Blocks ads on my phone over cellular,** because Tailscale sends the phone's DNS to Pi-hole.
4. **Sends an alert to my phone** when a service goes down, with Uptime Kuma and ntfy.

All of it is free. The whole evening took about two hours, and most of that was one billing page and one confusing log.

As in part 1, I used Claude Code. This time it also deployed Uptime Kuma over SSH and filled in the monitor forms in Chrome for me.

In the examples, the server is `192.168.1.50` and the router is `192.168.1.1`. Replace them with your own addresses.

## Step 1 - start after a power cut

A server that stays off after a power cut is not much use. Intel Mac minis have no BIOS menu for this. The setting is a register on the chipset, and you set it with `setpci`:

```bash
sudo setpci -s 00:1f.0 0xa4.b=0
```

The value resets on every boot, so it must run each time. A small systemd service does that:

```bash
sudo tee /etc/systemd/system/autopoweron.service >/dev/null <<'EOF'
[Unit]
Description=Mac mini power on after power loss

[Service]
Type=oneshot
ExecStart=/usr/bin/setpci -s 00:1f.0 0xa4.b=0

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now autopoweron.service
```

`systemctl status autopoweron.service` shows `inactive (dead)` with `status=0/SUCCESS`. That is correct for a service that runs once and stops.

Then test it for real: pull the power cord, wait 10 seconds and plug it in. Do not touch the power button. My Mac mini started, and SSH worked about a minute later.

## Step 2 - Tailscale for remote access

[Tailscale](https://tailscale.com/) puts your devices on one private network, wherever they are. My phone on cellular can reach the server as if it were at home. Nothing is open on the router.

### The billing trap

My first try used my own domain's email. Tailscale made that a business account with a trial: "Everything on Enterprise, free for two weeks". After the trial, the billing page offered only paid plans, from $8 per user per month. It had no free option.

I signed out and signed in again with **GitHub**. That made a new account on the free Personal plan, which has everything in this post. If you use a custom-domain email, sign in with GitHub, Google, Apple or Microsoft from the start.

If you get a 404 in the admin console after you change accounts, open it in a private window. The old account's cookies were the cause for me.

### Install it on the server

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up --accept-dns=false --advertise-routes=192.168.1.50/32
```

Open the link that it prints and sign in. Two of these options need a reason:

- **`--accept-dns=false`** keeps the server on its own DNS settings. The server must not send its own lookups through Tailscale to itself.
- **`--advertise-routes=192.168.1.50/32`** lets other Tailscale devices reach the server's home address, and only that one address. In part 1, Pi-hole's port 53 is tied to `192.168.1.50`. It does not answer on the server's Tailscale address (`100.x.x.x`). With this route, a phone on cellular can still send DNS to `192.168.1.50`, and I did not have to change the Pi-hole setup.

<div data-chart="dns-route">Comparison: where a phone on cellular sends its DNS query - to the server's Tailscale address (no answer), to 192.168.1.50 without a route (no answer), or to 192.168.1.50 with the /32 route (Pi-hole answers). Enable JavaScript to view.</div>

I installed Tailscale directly on Ubuntu, not in Docker. It is part of the network, so it should not depend on Docker.

### Approve it in the admin console

In the [admin console](https://login.tailscale.com/admin/machines), open the server's **⋯** menu:

1. **Disable key expiry.** Otherwise the server drops off Tailscale after a few months and waits for you to sign in again.
2. **Edit subnet routes** → check `192.168.1.50/32` → **Save**. Until you do this, the server shows an orange **Subnets** badge.

If the menu has no route item, the server did not advertise the route. Run `sudo tailscale set --advertise-routes=192.168.1.50/32` and reload the page.

### Send every device's DNS to Pi-hole

On the **DNS** page:

1. **Add nameserver** → **Custom** → `192.168.1.50`. Leave both toggles off.
2. Turn on **Override local DNS**.

Now every device that runs Tailscale uses Pi-hole, at home or away. On a phone, install the Tailscale app, sign in with the same account, and leave the phone's own DNS setting on automatic. On an iPhone, turn on **VPN On Demand** in the Tailscale app, so it reconnects by itself.

To test it, turn off Wi-Fi on the phone and open `http://192.168.1.50:8080/admin`. On cellular, the only way to reach that address is through Tailscale. If the Pi-hole page loads, it works.

**The cost:** if the server is off, Tailscale devices cannot look up any name. If that happens, turn off Tailscale on the device. This is why Step 1 comes first.

## "Why is every device 172.18.0.1?"

Pi-hole's Query Log now showed my phone's lookups, but every line came from `172.18.0.1`. That is not a device. It is the gateway of the Docker network that Pi-hole runs in.

There were two steps between the phone and Pi-hole:

1. By default, Tailscale replaces the source address of subnet route traffic with the server's own address. This is called SNAT.
2. Docker then passes the query into the container from its gateway, `172.18.0.1`.

<div data-chart="snat">Toggle: with SNAT on, the phone's query reaches Pi-hole from 172.18.0.1. With SNAT off, it keeps the phone's 100.x address. Enable JavaScript to view.</div>

The fix is one setting:

```bash
sudo tailscale set --snat-subnet-routes=false
```

After that, the log showed my phone by its Tailscale address, `100.x.x.x`. Ad blocking works the same both ways. The only difference is that you can see which device asked.

To show a name and not an address, open Pi-hole → **Settings** → **Local DNS Records**, and add a name such as `iphone` for the phone's Tailscale address. Tailscale keeps the same address for each device. Pi-hole refreshes client names about once per hour, or right away after `docker exec pihole pihole reloaddns`. You can check the record with `dig -x &lt;tailscale-ip&gt; @192.168.1.50`.

## Step 3 - Uptime Kuma

[Uptime Kuma](https://github.com/louislam/uptime-kuma) checks your services every minute and keeps a history. It runs in Docker like Pi-hole:

```yaml
# ~/homelab/uptime-kuma/compose.yml
services:
  uptime-kuma:
    image: louislam/uptime-kuma:2
    container_name: uptime-kuma
    restart: unless-stopped
    ports:
      - "3001:3001"
    volumes:
      - ./data:/app/data
```

```bash
cd ~/homelab/uptime-kuma && docker compose up -d
```

Open `http://192.168.1.50:3001`, select **SQLite** and create the admin account. Then add these monitors:

| Name | Type | Setting |
|---|---|---|
| Pi-hole DNS | DNS | Hostname `google.com`, resolver `192.168.1.50` |
| Pi-hole web | HTTP(s) | `http://192.168.1.50:8080/admin` |
| Router | Ping | `192.168.1.1` |
| Internet | Ping | `1.1.1.1` |

**Pi-hole DNS** is the important one. The web page can load while DNS is broken, and DNS is what every Tailscale device now depends on. The router and internet monitors tell you if the problem is outside the server.

One small thing: turn off **Domain Name Expiry Notification** on each monitor. It is on by default, and it only works for public domain names, not for IP addresses.

<img src="assets/images/blog/mac-mini-homelab-uptime-kuma.webp" alt="Uptime Kuma monitor list: Internet, Pi-hole DNS, Pi-hole web and Router, all at 100%" width="420" height="auto" />

## Step 4 - alerts on my phone with ntfy

Uptime Kuma can send alerts to more than 90 services. I picked [ntfy](https://ntfy.sh/): the app and the public server are free, and there is no account to create.

There are many apps with similar names. The official one is **ntfy** by **Philipp Heckel**, who runs ntfy.sh. The App Store and Google Play buttons on [ntfy.sh](https://ntfy.sh/) go to the correct app.

1. In the app, subscribe to a topic on `ntfy.sh`.
2. In Uptime Kuma, go to **Settings** → **Notifications** → **Set Up Notification** → type **Ntfy**. Enter the same topic, keep the server as `https://ntfy.sh`, and check **Default enabled** and **Apply on all existing monitors**.
3. Click **Test**. The alert arrives on the phone in a second or two.

Two decisions here:

- **Use the public server, not one on the homelab.** If the homelab is down, a ntfy server on the same machine cannot tell you so.
- **Pick a topic name that is hard to guess.** Topics on ntfy.sh are public, so anyone who knows the name can read the alerts. Mine contain only monitor names and up or down, but a random name costs nothing.

### What this setup cannot tell you

Pick a failure below and see which monitors turn red, and whether the phone gets an alert:

<div data-chart="failure-alerts">Diagram: which Uptime Kuma monitors go down, and whether a ntfy alert arrives, when Pi-hole stops, the internet or router goes down, or the whole server is off. Enable JavaScript to view.</div>

The last case is the real limit. Uptime Kuma runs on the Mac mini, so when the Mac mini is off, nothing checks and nothing sends an alert. Step 1 makes this less likely after a power cut, but it does not catch a dead SSD. For that, something outside the house must watch the server.

## Where it is now

| What | How |
|---|---|
| Ad blocking | Pi-hole, on every Tailscale device, at home and on cellular |
| Remote access | Tailscale, free plan, no open ports |
| Power cuts | `autopoweron.service` turns the Mac mini on again |
| Monitoring | Uptime Kuma, 4 monitors, every 60 seconds |
| Alerts | ntfy push to my phone |

The Mac mini barely notices any of it. The weakest part of the setup is now the 14-year-old SSD, so the next step is backups: the compose files, the `.env` passwords and the app data, copied off the machine every night. [Part 3](/blog/2027-01-01-mac-mini-homelab-restic-backblaze-b2-backups) does that with restic and Backblaze B2.

If you missed it, [part 1](/blog/2026-12-30-mac-mini-2012-homelab-ubuntu-docker-pihole) covers the Ubuntu install, Docker, Pi-hole and the router setting that took my server offline.
