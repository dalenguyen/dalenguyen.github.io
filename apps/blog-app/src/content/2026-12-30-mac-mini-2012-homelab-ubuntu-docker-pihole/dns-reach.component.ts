import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core'
import type { DnsScene, Outcome, SetupKey } from './dns-scene'

interface Hop {
  label: string
  pihole?: boolean
}

interface Setup {
  key: SetupKey
  label: string
  path: Hop[]
  inLog: boolean
  why: string
  fix: string
}

const SETUPS: Setup[] = [
  {
    key: 'normal',
    label: 'Normal',
    path: [{ label: 'Device' }, { label: 'Pi-hole', pihole: true }, { label: '1.1.1.1 / 9.9.9.9' }],
    inLog: true,
    why: 'The device asks Pi-hole. Pi-hole blocks ad domains and asks the internet for the rest.',
    fix: 'Nothing to fix.',
  },
  {
    key: 'vpn',
    label: 'VPN on',
    path: [{ label: 'Device' }, { label: 'VPN tunnel' }, { label: 'VPN’s DNS' }],
    inLog: false,
    why: 'The VPN sends DNS through its tunnel to its own server. Pi-hole never sees the query.',
    fix: 'Disconnect the VPN to test. Some VPN apps let you set a custom DNS server.',
  },
  {
    key: 'doh',
    label: 'Browser Secure DNS',
    path: [{ label: 'Browser' }, { label: 'HTTPS (port 443)' }, { label: 'Browser’s DNS provider' }],
    inLog: false,
    why: 'The browser sends its lookups over HTTPS to its own provider. Other apps on the device still use Pi-hole.',
    fix: 'Turn off Secure DNS in the browser settings, or point it at a provider you choose.',
  },
  {
    key: 'security',
    label: 'Security software',
    path: [{ label: 'Device' }, { label: 'Security software' }, { label: 'Its own answer' }],
    inLog: false,
    why: 'The software catches DNS before it leaves the device and answers by itself - even for a DNS server that does not exist.',
    fix: 'Do not test with this device. Check its web or DNS protection setting.',
  },
]

@Component({
  selector: 'blog-dns-reach',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="header">
        <span class="title">Does the query reach Pi-hole?</span>
        <span class="subtitle">DNS set to the Mac mini on every setup</span>
      </div>

      <div class="tabs">
        @for (s of setups; track s.key) {
          <button type="button" [class.active]="s.key === picked()" [disabled]="busy()" (click)="pick(s.key)">{{ s.label }}</button>
        }
      </div>

      <div class="stage" #stage [hidden]="!has3d()">
        <div class="controls">
          <button type="button" class="send" [disabled]="busy()" (click)="send(false)">Look up github.com</button>
          <button type="button" class="send ad" [disabled]="busy()" (click)="send(true)">Look up doubleclick.net</button>
        </div>
        @if (result(); as r) {
          <div class="result" [class.bad]="r.tone === 'bad'">{{ r.screen.replace('\n', ' - ') }}</div>
        }
      </div>

      <div class="path">
        @for (h of setup().path; track h.label; let last = $last) {
          <span class="hop" [class.pihole]="h.pihole">{{ h.label }}</span>
          @if (!last) {
            <span class="arrow">→</span>
          }
        }
      </div>

      <div class="log" [class.yes]="setup().inLog">
        <b>{{ setup().inLog ? 'In the Pi-hole Query Log' : 'Not in the Pi-hole Query Log' }}</b>
      </div>

      <p class="note">{{ setup().why }}</p>
      <p class="note"><b>Fix:</b> {{ setup().fix }}</p>
    </div>
  `,
  styles: [
    `
      :host { display: block; text-align: left; color: #e6edf3;
        font: 16px/1.6 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
      .card { background: #161b22; border: 1px solid #30363d; border-radius: 14px;
        padding: 20px; margin: 22px 0; display: grid; gap: 14px; }
      .header { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
      .title { font-size: 15px; font-weight: 700; }
      .subtitle { color: #9aa7b5; font-size: 13px; }
      .tabs { display: flex; flex-wrap: wrap; gap: 6px; }
      button { flex: 1 1 auto; min-width: 0; white-space: nowrap; font: inherit; font-size: 13px;
        color: #9aa7b5; background: #0b0f16; border: 1px solid #30363d; border-radius: 8px;
        padding: 6px 10px; cursor: pointer; }
      button.active { color: #e6edf3; border-color: #7c9cff; background: #1b2235; }
      .path { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; background: #0b0f16;
        border: 1px solid #30363d; border-radius: 10px; padding: 14px; }
      .hop { font-size: 13px; font-weight: 600; border: 1px solid #30363d; border-radius: 8px;
        padding: 6px 10px; background: #161b22; white-space: nowrap; }
      .hop.pihole { border-color: #5ad19a; color: #5ad19a; }
      .arrow { color: #9aa7b5; }
      .log { font-size: 14px; border-radius: 8px; padding: 8px 12px; color: #ff8a5c;
        background: #241812; border: 1px solid #5a3420; }
      .log.yes { color: #5ad19a; background: #10241a; border-color: #235a3c; }
      .note { margin: 0; color: #9aa7b5; font-size: 14px; }
      .note b { color: #e6edf3; }
      .stage { position: relative; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden;
        background: linear-gradient(#e9f1f7, #cfe0ee); border: 1px solid #30363d; }
      .stage[hidden] { display: none; }
      .stage canvas { display: block; width: 100%; height: 100%; }
      .controls { position: absolute; top: 10px; left: 10px; right: 10px; display: flex; flex-wrap: wrap; gap: 6px; }
      .send { flex: 0 1 auto; background: #14213a; color: #f7f7f2; border-color: #14213a; font-weight: 600; }
      .send.ad { background: #e23d3d; border-color: #e23d3d; }
      .send:disabled { opacity: 0.55; cursor: default; }
      .result { position: absolute; left: 10px; bottom: 10px; font-size: 13px; font-weight: 700; color: #fff;
        background: #25b36b; border-radius: 8px; padding: 4px 10px; }
      .result.bad { background: #e23d3d; }
      @media (max-width: 520px) { .stage { aspect-ratio: 4 / 3; } .send { font-size: 12px; padding: 4px 8px; } }
    `,
  ],
})
export class DnsReachComponent {
  readonly setups = SETUPS
  readonly picked = signal<SetupKey>('normal')
  readonly setup = computed(() => SETUPS.find((s) => s.key === this.picked()) ?? SETUPS[0])
  readonly has3d = signal(false)
  readonly busy = signal(false)
  readonly result = signal<Outcome | null>(null)
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage')
  private scene?: DnsScene
  private destroyed = false

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true
      this.scene?.dispose()
    })
    // Browser-only: three.js loads after first render. Without WebGL the
    // stage stays hidden and the 2D path below is the whole widget.
    afterNextRender(async () => {
      try {
        const { createDnsScene } = await import('./dns-scene')
        this.has3d.set(true)
        const scene = await createDnsScene(this.stage().nativeElement)
        if (this.destroyed) return scene.dispose()
        this.scene = scene
        scene.setSetup(this.picked())
      } catch {
        this.has3d.set(false)
      }
    })
  }

  pick(key: SetupKey) {
    this.picked.set(key)
    this.result.set(null)
    this.scene?.setSetup(key)
  }

  send(ad: boolean) {
    if (!this.scene || this.busy()) return
    this.busy.set(true)
    this.result.set(null)
    this.scene.play(this.picked(), ad, (o) => {
      this.result.set(o)
      this.busy.set(false)
    })
  }
}
