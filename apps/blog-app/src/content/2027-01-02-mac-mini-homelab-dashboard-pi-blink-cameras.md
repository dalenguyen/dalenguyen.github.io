---
title: "Homelab Part 4: A Raspberry Pi Dashboard and Private Copies of My Blink Camera Clips"
slug: 2027-01-02-mac-mini-homelab-dashboard-pi-blink-cameras
description: My Mac mini homelab now has a dashboard on an old Raspberry Pi 2 with a 7-inch screen, a watchdog that checks the server from outside, and a copy of every Blink motion clip on my own disk. Here is how I kept the dashboard read-only, why the Blink password is never stored, and how the clips play in a modal on the dashboard.
categories: ['homelab', 'linux', 'docker', 'self-hosted', 'security']
coverImage: https://dalenguyen.me/assets/images/blog/mac-mini-2012-homelab-ubuntu-docker-pihole.png
profileImage: assets/images/dale-nguyen-avatar.webp
published: 2027-01-02T12:00:00.000Z
author: Dale Nguyen
draft: false
---

In [part 1](/blog/2026-12-30-mac-mini-2012-homelab-ubuntu-docker-pihole), I turned a late 2012 Mac mini into a home server with Ubuntu Server, Docker and Pi-hole. In [part 2](/blog/2026-12-31-mac-mini-homelab-tailscale-uptime-kuma-ntfy), I added Tailscale and phone alerts with Uptime Kuma and ntfy. In [part 3](/blog/2027-01-01-mac-mini-homelab-restic-backblaze-b2-backups), I added nightly encrypted backups.

This post is the fun part. The homelab now has:

1. **A dashboard** with [Homepage](https://gethomepage.dev/), on a Raspberry Pi 2 with a 7" screen on my desk.
2. **A watchdog on the Pi** that tells my phone when the Mac mini is down. Uptime Kuma cannot do that, because it runs on the Mac mini.
3. **A copy of every Blink motion clip** on the Mac mini, with a preview page and the newest clips at the top of the dashboard.

The theme of this post is security. A dashboard sees every service, and camera clips are the most private data in the house. For each part, I show what it can touch and what it cannot.

As in the other parts, I used Claude Code. It wrote the scripts and tested the pages in Chrome. I typed the Blink password and the 2FA code myself.

## Part A - the dashboard

### Why Homepage

Homepage is one Docker container with YAML files for settings. There is no database and no login page. It has ready-made widgets for Pi-hole, Uptime Kuma and Glances, which are the services I already run.

My dashboard shows:

- **Top bar:** date and time, Toronto weather ([Open-Meteo](https://open-meteo.com/), no API key) and the server CPU, RAM and disk.
- **Cards:** Pi-hole stats, Uptime Kuma status, and graphs for CPU temperature, network and disk activity.
- **A health badge** on each card that shows if the container is running.
- **Links** to Cockpit and to the clip page, as icons.

This is the dashboard on the Raspberry Pi screen on my desk (Part B shows how I set up the Pi):

<figure>
  <img src="assets/images/blog/mac-mini-homelab-pi-dashboard.webp" alt="The Homepage dashboard on the Pi screen at 1024x600: the newest camera clips at the top, then Pi-hole and Uptime Kuma cards, then CPU temperature, network and disk graphs, and two link icons. Camera images are blurred." width="100%" height="auto" />
  <figcaption>The dashboard on the Raspberry Pi 2 status display (1024x600, screenshot from the Pi). Camera images blurred for this post.</figcaption>
</figure>

### The Docker socket trap

The health badges need container status, and the usual way to get it is to mount `/var/run/docker.sock` into Homepage. Do not do that. Read access to the Docker socket is root on the host: anything that can talk to the socket can start a container with the host disk mounted.

I put [docker-socket-proxy](https://github.com/Tecnativa/docker-socket-proxy) between them. It is a small proxy that lets only some API calls through:

```yaml
services:
  homepage:
    image: ghcr.io/gethomepage/homepage:v2.11.0
    environment:
      # Homepage blocks host names that are not in this list (LAN and Tailscale)
      HOMEPAGE_ALLOWED_HOSTS: 192.168.2.53:3000,100.x.y.z:3000
    # no docker.sock here
  dockerproxy:
    image: tecnativa/docker-socket-proxy:3.4
    environment:
      CONTAINERS: 1 # list containers and their status
      POST: 0 # no start, stop, create or delete
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
    # no ports: only Homepage can reach it, inside the compose network
```

In Homepage, `docker.yaml` points to the proxy:

```yaml
my-docker:
  host: dockerproxy
  port: 2375
```

I tested it. A request to stop a container through the proxy returns `403`. If Homepage is ever broken into, the attacker can read container names, not stop them.

### Graphs with Glances

The CPU temperature, network and disk graphs come from [Glances](https://nicolargo.github.io/glances/). I run it as API only, with no web page.

One version note: **stay on Glances 4.x** for now. Glances 5 moved to a new API (`/api/5`), and Homepage v2.11.0 still reads the 4.x API. With Glances 5, the graphs are empty.

### Uptime Kuma on the dashboard

The Uptime Kuma widget does not log in to Kuma. It reads a public **status page**. I made a status page named `homelab` with all my monitors, and the widget shows "sites up", "sites down" and the uptime.

The trap: the widget only counts monitors that are on that status page. When you add a monitor in Kuma, add it to the status page too, or the dashboard says everything is fine while the new monitor is down.

## Part B - a Raspberry Pi 2 as the status display

I had a Raspberry Pi 2 Model B (2015, 1 GB RAM) and a 7" HDMI screen (1024x600) in a drawer. It is too slow for most homelab jobs, but it can show one web page.

### A kiosk that comes back by itself

I installed Raspberry Pi OS 13 (32-bit, with desktop). The desktop runs on Wayland with labwc. A small script waits until Homepage answers, then opens Chromium full screen. If Chromium closes or crashes, the loop opens it again:

```sh
#!/bin/sh
# ~/bin/kiosk.sh, started from ~/.config/labwc/autostart
URL=http://192.168.2.53:3000
while true; do
  until curl -s -o /dev/null --max-time 5 "$URL"; do sleep 5; done
  chromium --kiosk --noerrdialogs --disable-infobars --no-first-run \
    --password-store=basic --ozone-platform=wayland --hide-scrollbars \
    --disable-features=Translate --check-for-update-interval=31536000 "$URL"
  sleep 5
done
```

This loop also gives me an easy reload from the Mac: `ssh pi 'pkill -x chromium'`. Chromium closes, and 5 seconds later it opens with the new page.

On 1 GB of RAM, every MB counts:

- **No desktop or panel.** I commented out the `pcmanfm-pi` and `wf-panel-pi` lines in `/etc/xdg/labwc/autostart`. That saves about 120 MB.
- **No screen blanking:** `sudo raspi-config nonint do_blanking 1`.
- **Screen off at night.** Two cron lines turn the screen off at 23:00 and on at 07:00:

```cron
0 23 * * * WAYLAND_DISPLAY=wayland-0 XDG_RUNTIME_DIR=/run/user/1000 wlr-randr --output HDMI-A-1 --off
0 7 * * *  WAYLAND_DISPLAY=wayland-0 XDG_RUNTIME_DIR=/run/user/1000 wlr-randr --output HDMI-A-1 --on
```

The Pi gets too little power from my old supply. `vcgencmd get_throttled` says `0x50005` (under-voltage), so the CPU stays at 600 MHz. It still works: the widgets show "API Error" for about 2 minutes after a start, then they load. A 5 V 2.5 A supply would fix it.

### Fit the page to 1024x600

Homepage puts each group in a column by default, and the page was too tall for the screen. In `settings.yaml`, I put the cards of each group in a row:

```yaml
layout:
  Cameras:
    style: row
    columns: 1
  Homelab:
    style: row
    columns: 2
  Server:
    style: row
    columns: 3
  Links:
    style: row
    columns: 6
    iconsOnly: true
```

Homepage also loads your own CSS from `config/custom.css`. On short screens, I hide the group titles, so the whole page fits the Pi without scrolling. A phone or a laptop still shows them:

```css
@media (max-height: 640px) {
  .services-group > button,
  .bookmark-group > button { display: none; }
  .services-list { margin-top: 0; }
}
```

The screenshot at the top of Part A is the result: everything fits on the 7" screen.

### Who watches the watcher?

In part 2, I wrote down a limit: Uptime Kuma runs on the Mac mini. If the Mac mini is dead, Kuma is dead too, and nobody tells my phone.

The Pi is a second machine on the network, so now it checks the Mac mini from outside. A shell script runs from cron every 5 minutes. It checks three things:

1. **Pi-hole DNS**: it sends a real DNS query to port 53 (with a few lines of Python, because the Pi has no `dig`).
2. **Uptime Kuma**: an HTTP request to port 3001.
3. **Homepage**: an HTTP request to port 3000.

After 2 failed runs in a row (10 minutes), it sends "Mac mini DOWN" to ntfy. When all checks pass again, it sends "Mac mini back up". The main part:

```sh
# If the Pi cannot reach the router, the problem is the Pi's own Wi-Fi. Do nothing.
ping -c 2 -W 3 192.168.2.1 >/dev/null 2>&1 || exit 0

if [ -n "$failed" ]; then
  count=$((count + 1)); echo "$count" > "$STATE"
  [ "$count" -eq 2 ] && notify "Mac mini DOWN" high rotating_light "Not answering:$failed"
else
  [ "$count" -ge 2 ] && notify "Mac mini back up" default white_check_mark "All checks pass again"
  [ "$count" -ne 0 ] && echo 0 > "$STATE"
fi
```

The router check at the top is important. The Pi is on Wi-Fi, and Wi-Fi drops. Without that line, every Wi-Fi drop on the Pi would send "Mac mini DOWN" to my phone.

And the other way: Uptime Kuma on the Mac mini pings the Pi, with 3 retries for Wi-Fi drops. Each machine watches the other one.

To test it without turning anything off, I point the script at an IP address where nothing answers, and use a test state file:

```bash
MINI=192.168.2.250 STATE=/tmp/wd-test ~/bin/mini-watchdog.sh   # 1st fail: nothing
MINI=192.168.2.250 STATE=/tmp/wd-test ~/bin/mini-watchdog.sh   # 2nd fail: "Mac mini DOWN"
STATE=/tmp/wd-test ~/bin/mini-watchdog.sh                      # all pass: "Mac mini back up"
```

## Part C - Blink cameras, on my own disk

I have two Blink Outdoor cameras and a Sync Module Core. The cameras record a short clip when they see motion, and the clips go to the Blink cloud.

### Which plan, in Canada

Without a plan, Blink cameras give you live view and motion alerts, but no saved clips. The Amazon "multi-camera Basic" options that I saw online are not sold in Canada. In the Blink app in Canada, the choice was:

| Plan | Price | What you get |
|---|---|---|
| Basic | CA$50/year, per camera | Saved clips for one camera |
| Plus | CA$150/year | Saved clips for all cameras at one site |

I bought one Basic plan, for the front camera. The back camera has alerts and live view only. If I want clips from both cameras later, I can change to Plus in the app.

### Why a copy

The Blink cloud keeps the clips, so why copy them?

- **The clips stay mine** if the plan ends, or if the account has a problem.
- **I can watch them on my own dashboard,** over Tailscale, without the Blink app.
- **No new cloud service** sees my camera clips. The copy goes from Blink straight to my own disk.

### Security first: a token, never the password

Blink has no public API. [blinkpy](https://github.com/fronzbot/blinkpy) is an unofficial Python library, used by the Home Assistant Blink integration. That has two results for security:

1. **Blink can break it at any time.** I added an alert for that (below).
2. **It logs in as me.** Whatever it saves on disk is as good as my Blink account. My account can see both cameras live.

So the rules for the script are:

- **The password is never saved.** I log in one time by hand, with email, password and the 2FA code. blinkpy then saves a token. By default, blinkpy also saves the password in the same file. `save_password=False` turns that off. I checked the file: the word "password" is not in it.
- **The token file is `600`** and is not in any Git repository.
- **The script runs in Docker as my user,** not as root, and it can only write to two folders: its token folder and the clip folder.
- **The token is saved again after each run,** because Blink can change it.

The whole script is about 60 lines. The login part:

```python
from blinkpy.auth import Auth, BlinkTwoFARequiredError
from blinkpy.blinkpy import Blink
from blinkpy.helpers.util import json_load

CRED = "/data/credentials.json"

async def main():
    login = sys.argv[1:] == ["login"]
    async with ClientSession() as session:
        blink = Blink(session=session)
        if login:
            # One time, by hand: asks for email, password and the 2FA code.
            blink.auth = Auth(session=session, save_password=False)
            try:
                await blink.start()
            except BlinkTwoFARequiredError:
                await blink.prompt_2fa()
                await blink.setup_post_verify()
        else:
            # From cron: token only. Never asks for anything.
            blink.auth = Auth(await json_load(CRED), no_prompt=True,
                              session=session, save_password=False)
            if not await blink.start():
                sys.exit("Blink login failed. Run login again.")

        await blink.save(CRED)  # the token can change on each run
        os.chmod(CRED, 0o600)

        since = (datetime.now() - timedelta(days=2)).strftime("%Y/%m/%d %H:%M")
        await blink.download_videos("/clips", since=since, camera="all", stop=10, delay=2)
```

`no_prompt=True` is important for the cron run. If the token stops working, the script stops with an error. It never sits and waits for a password that nobody types.

After the download, the script deletes local clips older than 90 days. Then it tells Uptime Kuma that the run was good.

The `Dockerfile` installs one pinned package:

```dockerfile
FROM python:3.13-slim
RUN pip install --no-cache-dir blinkpy==0.27.0
COPY blink_sync.py /app/blink_sync.py
ENTRYPOINT ["python", "/app/blink_sync.py"]
```

And the compose file:

```yaml
services:
  blink:
    build: .
    image: homelab-blink
    user: "1000:1000" # my user, not root
    environment:
      TZ: America/Toronto
      KUMA_PUSH_URL: ${KUMA_PUSH_URL:-} # from .env (chmod 600)
    volumes:
      - ./data:/data # token only
      - /home/dalenguyen/blink-clips:/clips
```

The first login, with my hands on the keyboard:

```bash
cd ~/homelab/blink && docker compose run --rm -it blink login
```

```text
Logged in. Cameras: Front, Back
```

### Every 30 minutes, with an alert

This is not a service that keeps running. Cron starts the container every 30 minutes, and `--rm` deletes it after the run:

```cron
*/30 * * * * cd $HOME/homelab/blink && docker compose run --rm -q blink >> $HOME/homelab/blink/sync.log 2>&1
```

The alert works like the backup alert in part 3. In Uptime Kuma, I made a **Push** monitor with a 2-hour interval. The script calls the push URL only at the end of a good run:

```python
if os.environ.get("KUMA_PUSH_URL"):
    urllib.request.urlopen(os.environ["KUMA_PUSH_URL"], timeout=10)
```

If Blink changes its API, the token stops working or the disk is full, the script stops before that line. After 2 hours (4 failed runs), Kuma marks the monitor down and ntfy tells my phone. The push URL has a secret token in it, so it is in `.env` (`600`) on the server, not in the compose file.

### A clip page that can only read

The clips are MP4 files in `~/blink-clips`. To watch them in a browser, I run nginx with the folder mounted **read-only**:

```yaml
services:
  clips:
    image: nginx:1.30.9-alpine
    ports:
      - "8081:80"
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
      - ./html:/usr/share/nginx/html:ro
      - /home/dalenguyen/blink-clips:/clips:ro
      - /etc/localtime:/etc/localtime:ro # Toronto time
```

```nginx
server {
    listen 80;
    root /usr/share/nginx/html;

    location ~ \.html$ {
        add_header Cache-Control "no-cache";
    }

    # Clip files, and a JSON list of them for the pages
    location /clips/ {
        alias /clips/;
        autoindex on;
        autoindex_format json;
    }
}
```

`autoindex_format json` gives a list of the files as JSON. The page is one HTML file that reads that list: a grid of clips, newest first, grouped by day, with a preview frame. Hover plays the clip in its card, and a click opens a big player with older, newer and download buttons.

<figure>
  <img src="assets/images/blog/mac-mini-homelab-blink-clip-page.webp" alt="The clip page: a header with 'Blink clips, 2 clips' and All and Front camera filters, then two clips under Today, at 14:07 (5 seconds) and 12:49 (8 seconds). Camera images are blurred." width="100%" height="auto" />
  <figcaption>The clip page on the Mac mini. Camera images blurred for this post.</figcaption>
</figure>

Blink names the files in UTC, for example `front-2026-12-31t19-07-12-00-00.mp4`. The page reads the date from the name and shows Toronto time.

What this page can and cannot do:

- **It cannot change or delete a clip.** Every mount is read-only, and nginx serves files only. I tested a `PUT`: it returns `405`.
- **It has no login.** That is acceptable only because it is not on the internet. It is open on my home network and on Tailscale, and **I will never forward a port to it**. If you build this, do not put it on the internet without a login in front of it.
- **The clips are not in the B2 backup.** 90 days of video is too big for the free 10 GB, and the Blink cloud keeps them too.

### The newest clips on the dashboard

The last step: the 4 newest clips at the top of the dashboard, and a tap opens a player.

Homepage has an `iframe` widget, so the card is a second small page on the clip server, `latest.html`:

```yaml
- Cameras:
    - Latest clips:
        icon: mdi-cctv
        href: http://192.168.2.53:8081
        widget:
          type: iframe
          name: blinkclips
          src: http://192.168.2.53:8081/latest.html
          classes: h-28
          allowScrolling: "no"
```

The hard part is the player. A modal inside the iframe can only be as big as the card. I wanted it to cover the whole dashboard.

Homepage also loads your own JavaScript from `config/custom.js`. So the card does not open the player. It asks Homepage to open it, with `postMessage`:

```js
// latest.html (in the iframe), when a clip is tapped
window.parent.postMessage({ type: 'blink-clip', index: i, list }, '*');
```

```js
// custom.js (on Homepage)
window.addEventListener('message', e => {
  const origin = new URL(e.origin);
  if (origin.port !== '8081' || !e.data || e.data.type !== 'blink-clip') return;
  if (!dlg) build();      // a <dialog> with a <video>, older/newer, "All clips", Close
  base = e.origin;
  list = e.data.list;
  show(e.data.index);
});
```

The modal is a normal `&lt;dialog&gt;` element. Esc or a click outside closes it, and the arrow keys go to the older or newer clip.

About security: Homepage accepts the message only from port 8081, and the only thing the message can do is play a video file from the sender. It cannot run code on Homepage. On a network that only I use, that is enough. If you share your network, check the full origin (host and port), not only the port.

Two more details made it work everywhere:

- **LAN and Tailscale.** The card URL has the LAN IP address in it, so it did not load on my phone over Tailscale. `custom.js` changes the iframe to the same host as the dashboard, so it works with both addresses.
- **Cached pages.** After an update, my phone still showed the old card. The `Cache-Control: no-cache` line in the nginx config fixed it: the browser now asks for a new version each time.

I tested it in Chrome DevTools on desktop and at phone size (390 px), and on the real Pi screen: the clips show at the top, the page fits without scrolling, and on the phone the player uses the full width.

<figure>
  <img src="assets/images/blog/mac-mini-homelab-blink-modal-phone.webp" alt="The modal player open on a phone over the dashboard, with the title 'Front - 14:07' and older, newer, All clips and Close buttons below the video. The video is blurred." width="420" height="auto" />
  <figcaption>The modal player on a phone (390 px wide). Video blurred for this post.</figcaption>
</figure>

## Where it is now

| What | How |
|---|---|
| Ad blocking | Pi-hole, on every Tailscale device, at home and on cellular |
| Remote access | Tailscale, free plan, no open ports |
| Power cuts | `autopoweron.service` turns the Mac mini on again |
| Monitoring | Uptime Kuma, 7 monitors, ntfy alerts. The Pi watches the Mac mini, and the Mac mini watches the Pi |
| Backups | restic to Backblaze B2 (Toronto), every night, encrypted, restore tested |
| Dashboard | Homepage on a Raspberry Pi 2 kiosk, read-only Docker access through a proxy |
| Cameras | Blink clips copied every 30 minutes, token only, read-only clip page, newest clips on the dashboard |

The security rules from this post, in one list:

1. **Never give a dashboard the Docker socket.** Use a proxy that allows read only.
2. **Never store a password when a token works.** Check the file to make sure.
3. **Mount data read-only** in every container that only needs to read it.
4. **No login means no internet.** LAN and Tailscale only.
5. **Alert on silence.** A push monitor finds the jobs that stop quietly.

If you missed them, [part 1](/blog/2026-12-30-mac-mini-2012-homelab-ubuntu-docker-pihole) covers Ubuntu, Docker and Pi-hole, [part 2](/blog/2026-12-31-mac-mini-homelab-tailscale-uptime-kuma-ntfy) covers Tailscale and phone alerts, and [part 3](/blog/2027-01-01-mac-mini-homelab-restic-backblaze-b2-backups) covers backups.
