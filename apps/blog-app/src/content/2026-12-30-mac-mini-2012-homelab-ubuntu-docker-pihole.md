---
title: "Turning a 2012 Mac mini into a Homelab with Ubuntu Server, Docker and Pi-hole"
slug: 2026-12-30-mac-mini-2012-homelab-ubuntu-docker-pihole
description: A late 2012 Mac mini makes a good small home server. Here is the full setup - bootable USB, Ubuntu Server, a browser dashboard, Docker and Pi-hole - plus the old Broadcom Wi-Fi chip and the router setting that took my server offline.
categories: ['homelab', 'linux', 'docker', 'self-hosted']
coverImage: https://dalenguyen.me/assets/images/blog/mac-mini-2012-homelab-ubuntu-docker-pihole.png
profileImage: assets/images/dale-nguyen-avatar.webp
published: 2026-12-30T12:00:00.000Z
author: Dale Nguyen
draft: false
---

I had a late 2012 Mac mini: a 2.3 GHz Core i7, 16 GB of RAM and a 120 GB SSD. It is still a capable little server. It is quiet, it is small, and it has a Gigabit Ethernet port.

So I erased macOS and turned it into a homelab. It now runs Ubuntu Server, has a dashboard that I open in a browser, and blocks ads with Pi-hole.

I did the setup with Claude Code beside me. It wrote the commands, and once SSH worked it could check the server directly. Two things still went wrong, and they are the most useful part of this post: **the Wi-Fi chip** and **one DNS field in my router**.

## What you need

- An Intel Mac mini. Mine is the late 2012 model.
- A USB drive of 4 GB or more. It will be erased.
- A second computer to write the USB. I used a MacBook.
- A monitor and a wired keyboard, for the install only.
- **An Ethernet cable.** Do not skip this one.

> **This erases both the USB drive and the Mac mini's disk.** Copy off anything you want to keep first.

## Step 1 - pick the OS

I started with Linux Mint, then changed my mind. Mint is a good desktop, but a home server does not need a desktop. **Ubuntu Server** uses less memory, and I can manage all of it from another computer.

I used Ubuntu Server 26.04.1 LTS, the `live-server-amd64` image from [releases.ubuntu.com](https://releases.ubuntu.com/26.04/).

## Step 2 - write the USB

Check the download first. The result must match the line for your file in `SHA256SUMS` on the download page:

```bash
shasum -a 256 ~/Downloads/ubuntu-26.04.1-live-server-amd64.iso
```

Find the USB drive:

```bash
diskutil list external physical
```

Then write the image. Replace `diskN` with your USB drive's number, and check it twice, because `dd` erases whatever you point it at:

```bash
diskutil unmountDisk diskN
sudo dd if="$HOME/Downloads/ubuntu-26.04.1-live-server-amd64.iso" \
  of=/dev/rdiskN bs=4m status=progress
```

Mine took about five and a half minutes. Afterward my MacBook could not see the drive at all, and I thought it was dead. It booted the Mac mini without a problem, so test it there before you throw it away.

## Step 3 - install Ubuntu

Plug in the USB and the Ethernet cable. Turn on the Mac mini and immediately hold **Option** (**Alt** on a Windows keyboard). Select **EFI Boot**.

The startup screen also offers to join Wi-Fi. Ignore it. That connection belongs to Apple's firmware, and Ubuntu does not get it.

Most installer screens are fine with the defaults. These are the choices that matter:

| Screen | Choice |
|---|---|
| Type of install | **Ubuntu Server**, not minimized |
| Third-party drivers | Yes |
| Network | Check that the wired port has an IP address |
| Proxy | Empty |
| Storage | Use an entire disk, with LVM |
| Ubuntu Pro | Skip for now |
| SSH | **Install OpenSSH server** |
| Featured snaps | None |

### Do not lose half of your disk

On the storage summary, look at `ubuntu-lv`. The installer gave it only 54 GB of my 108 GB and left the rest unused. Select **ubuntu-lv**, then **Edit**, and set the size to the maximum.

<div data-chart="disk-size">Bar: the installer gave ubuntu-lv 54 GB of the 108 GB disk. Set the size to the maximum to use all of it. Enable JavaScript to view.</div>

## Step 4 - add a dashboard

No desktop does not mean no UI. [Cockpit](https://cockpit-project.org/) gives you a web page with CPU, memory, disks, logs, updates and a terminal:

```bash
sudo apt update && sudo apt install -y cockpit
sudo systemctl enable --now cockpit.socket
```

Open `https://&lt;server-ip&gt;:9090` and log in with your Ubuntu user. The browser shows a certificate warning, because the server made its own certificate.

From here you do not need the monitor or the keyboard. I also reserved the server's IP address in the router, so that the address does not change.

## Step 5 - Wi-Fi, and why I gave up on it

This model has a Broadcom BCM4331 chip. Ubuntu loads the `b43` driver for it, but the firmware is missing:

```bash
sudo apt install -y firmware-b43-installer
sudo modprobe -r b43 && sudo modprobe b43
```

That made the Wi-Fi interface appear. Then the connection failed with this:

```
ctrl_iface exists and seems to be in use - cannot override it
```

Two programs wanted the same chip. Ubuntu Server had set up networking through netplan, but NetworkManager was running too and had taken the Wi-Fi. I told NetworkManager to leave it alone:

```ini
# /etc/NetworkManager/conf.d/90-wifi-unmanaged.conf
[keyfile]
unmanaged-devices+=interface-name:wlp2s0b1
```

It connected. After the next restart, it did not: the log showed `authentication timed out` again and again. It came back later, but a server that is online only sometimes is not much of a server.

So I turned Wi-Fi off and kept the cable. **If you can put the Mac mini next to your router, skip this whole step.**

## Step 6 - install Docker

I used [Docker's own apt repository](https://docs.docker.com/engine/install/ubuntu/) instead of the snap:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

codename=$(. /etc/os-release && echo "$VERSION_CODENAME")
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $codename stable" |
  sudo tee /etc/apt/sources.list.d/docker.list >/dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io \
  docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
```

Log out and in again, then run `docker run --rm hello-world`.

The last install line lets your user run Docker without `sudo`. That is close to full control of the machine, so do it only for an account you trust.

## Step 7 - run Pi-hole

[Pi-hole](https://pi-hole.net/) is a DNS server that refuses to look up ad domains. Create a folder for it on the server, with a random password in a private file:

```bash
mkdir -p ~/homelab/pihole && cd ~/homelab/pihole
(umask 077; echo "PIHOLE_PASSWORD=$(openssl rand -hex 10)" > .env)
```

Save this as `compose.yml` in the same folder. Replace `192.168.1.50` with your server's address, and set your own time zone:

```yaml
services:
  pihole:
    image: pihole/pihole:2026.12.0
    container_name: pihole
    restart: unless-stopped
    ports:
      - "192.168.1.50:53:53/tcp"
      - "192.168.1.50:53:53/udp"
      - "8080:80/tcp"
    environment:
      TZ: America/Toronto
      FTLCONF_webserver_api_password: ${PIHOLE_PASSWORD:?set in .env}
      FTLCONF_dns_upstreams: 1.1.1.1;9.9.9.9
      FTLCONF_dns_listeningMode: ALL
    volumes:
      - ./etc-pihole:/etc/pihole
```

Port 53 is tied to the server's own address on purpose. Ubuntu already uses port 53 on localhost for its own DNS service, and this avoids the conflict.

Start it, then test one normal domain and one ad domain:

```bash
docker compose up -d
docker exec pihole dig +short @192.168.1.50 github.com       # an IP address
docker exec pihole dig +short @192.168.1.50 doubleclick.net  # 0.0.0.0
```

`0.0.0.0` means blocked. The admin page is at `http://&lt;server-ip&gt;:8080/admin`.

<img src="assets/images/blog/mac-mini-homelab-pihole-dashboard.webp" alt="Pi-hole dashboard: 3,069 total queries, 637 blocked (20.8%), 85,524 domains on the blocklist, 7 active clients" width="100%" height="auto" />

On the first evening, Pi-hole answered 3,069 queries from 7 devices and blocked 637 of them - about one in five. The default blocklist has 85,524 domains. Memory use is 4.5%, and the load average stays under 0.5. The old Mac mini has a lot of capacity left.

## The router setting that took my server offline

I wanted Pi-hole for the whole house, so I opened my router's **DNS** page and entered the server's address. It saved without a complaint.

A few minutes later the server could not reach the router or the internet.

It was a confusing failure. My laptop could still open the Pi-hole page. Docker still reported the container as `healthy`. Ad domains were still blocked. Only normal lookups failed, because Pi-hole had to ask the internet for those.

My first suspect was the Wi-Fi, which had just reconnected next to the cable. Turning it off changed nothing. The logs then showed that Pi-hole had worked for about 20 minutes with both connections up, and stopped around the time I saved the router page.

I can't see inside the router, but this is the likely reason: that page sets the DNS server for the router's **internet side**. The router then sends all traffic for that address out to the internet, and replies to my server went the wrong way.

Putting the old value back was not enough. The server came back after I set that field to a public DNS server, `1.1.1.1`. If yours stays offline, restart the router too.

**What to do instead:**

- **Set DNS on each device.** This is what I use. It takes about two minutes per device.
- **Use the router's DHCP page,** if it has a DNS field. That is the setting that tells your devices which DNS server to use.
- **Let Pi-hole do DHCP.** It covers every device, but then your network depends on the Mac mini.

<div data-chart="dns-choice">Comparison: where to point DNS at Pi-hole - each device, the router's DHCP page, or Pi-hole's own DHCP - and why the router's internet (WAN) DNS field is the wrong one. Enable JavaScript to view.</div>

## "Why is my device not in the Pi-hole log?"

Some devices skip Pi-hole even with the right DNS setting:

- **A VPN is on.** It normally uses its own DNS. When I connected one on another machine, its queries to Pi-hole stopped.
- **The browser uses Secure DNS.** Chrome, Edge and Firefox can all do this.
- **Security software intercepts DNS.** My laptop does this. It even got an answer from an address that has no DNS server, so it was useless for testing.

<div data-chart="dns-reach">Diagram: where a DNS query goes with a VPN, browser Secure DNS, or security software, and why it skips Pi-hole. Enable JavaScript to view.</div>

The Query Log is the real test. If a device is not in there, it is not using Pi-hole.

## Was it worth it?

Yes. A 14-year-old computer now has a job, and I have a place to try things. If I did it again, I would change three things:

1. Use the cable from the start and never touch the Wi-Fi.
2. Test network changes **from the server**, not from my laptop.
3. Write down the router's old settings before I change them.

**Next:** in [part 2](/blog/2026-12-31-mac-mini-homelab-tailscale-uptime-kuma-ntfy), the Mac mini starts by itself after a power cut, I reach it from anywhere with Tailscale, and my phone gets an alert when something goes down.

If you want to see how the parts of a homelab fit together, I also built a set of interactive 3D lessons: [Homelab, Hands On](https://how-to-homelab.vercel.app/).
