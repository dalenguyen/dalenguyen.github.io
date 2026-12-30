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
import type { HomelabScene, Outcome, RouteKey } from './homelab-scene'

interface Hop {
  label: string
  ok?: boolean
  bad?: boolean
}

interface Option {
  key: RouteKey
  label: string
  path: Hop[]
  works: boolean
  why: string
}

const OPTIONS: Option[] = [
  {
    key: 'tailscale-ip',
    label: 'DNS = server’s 100.x address',
    path: [{ label: 'Phone on cellular' }, { label: 'Tailscale tunnel' }, { label: 'Server 100.x.x.x:53', bad: true }],
    works: false,
    why: 'The query reaches the server, but Pi-hole’s port 53 is tied to 192.168.1.50 only. Nothing answers on the Tailscale address.',
  },
  {
    key: 'no-route',
    label: 'DNS = 192.168.1.50, no route',
    path: [{ label: 'Phone on cellular' }, { label: 'Cellular network' }, { label: 'Some other 192.168.1.50', bad: true }],
    works: false,
    why: 'Tailscale does not know that address, so the phone sends it to the cellular network. Your home server is not there.',
  },
  {
    key: 'route',
    label: 'DNS = 192.168.1.50, with /32 route',
    path: [{ label: 'Phone on cellular' }, { label: 'Tailscale tunnel' }, { label: 'Server' }, { label: 'Pi-hole 192.168.1.50:53', ok: true }],
    works: true,
    why: 'The approved route tells every Tailscale device to send traffic for 192.168.1.50 through the server. Pi-hole answers as if the phone were at home.',
  },
]

@Component({
  selector: 'blog-dns-route',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="header">
        <span class="title">Where does the phone’s DNS query go?</span>
        <span class="subtitle">Phone on cellular, Tailscale on, Pi-hole from part 1</span>
      </div>

      <div class="tabs">
        @for (o of options; track o.key) {
          <button type="button" [class.active]="o.key === picked()" [disabled]="busy()" (click)="pick(o.key)">{{ o.label }}</button>
        }
      </div>

      <div class="stage" #stage [hidden]="!has3d()">
        <div class="controls">
          <button type="button" class="send" [disabled]="busy()" (click)="send()">Send a DNS query</button>
        </div>
        @if (result(); as r) {
          <div class="result3d" [class.bad]="r.tone === 'bad'">{{ r.screen.replace('\n', ' - ') }}</div>
        }
      </div>

      <div class="path">
        @for (h of option().path; track h.label; let last = $last) {
          <span class="hop" [class.ok]="h.ok" [class.bad]="h.bad">{{ h.label }}</span>
          @if (!last) {
            <span class="arrow">→</span>
          }
        }
      </div>

      <div class="result" [class.yes]="option().works">
        <b>{{ option().works ? 'Pi-hole answers. Ads are blocked.' : 'No answer. The phone cannot look up any name.' }}</b>
      </div>

      <p class="note">{{ option().why }}</p>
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
      button { flex: 1 1 auto; min-width: 0; font: inherit; font-size: 13px;
        color: #9aa7b5; background: #0b0f16; border: 1px solid #30363d; border-radius: 8px;
        padding: 6px 10px; cursor: pointer; }
      button.active { color: #e6edf3; border-color: #7c9cff; background: #1b2235; }
      .path { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; background: #0b0f16;
        border: 1px solid #30363d; border-radius: 10px; padding: 14px; }
      .hop { font-size: 13px; font-weight: 600; border: 1px solid #30363d; border-radius: 8px;
        padding: 6px 10px; background: #161b22; white-space: nowrap; }
      .hop.ok { border-color: #5ad19a; color: #5ad19a; }
      .hop.bad { border-color: #ff8a5c; color: #ff8a5c; }
      .arrow { color: #9aa7b5; }
      .result { font-size: 14px; border-radius: 8px; padding: 8px 12px; color: #ff8a5c;
        background: #241812; border: 1px solid #5a3420; }
      .result.yes { color: #5ad19a; background: #10241a; border-color: #235a3c; }
      .note { margin: 0; color: #9aa7b5; font-size: 14px; }
      .stage { position: relative; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden;
        background: linear-gradient(#e9f1f7, #cfe0ee); border: 1px solid #30363d; }
      .stage[hidden] { display: none; }
      .stage canvas { display: block; width: 100%; height: 100%; }
      .controls { position: absolute; top: 10px; left: 10px; right: 10px; display: flex; flex-wrap: wrap; gap: 6px; }
      .send { flex: 0 1 auto; background: #14213a; color: #f7f7f2; border-color: #14213a; font-weight: 600; }
      .send:disabled { opacity: 0.55; cursor: default; }
      .result3d { position: absolute; left: 10px; bottom: 10px; font-size: 13px; font-weight: 700; color: #fff;
        background: #25b36b; border-radius: 8px; padding: 4px 10px; }
      .result3d.bad { background: #e23d3d; }
      @media (max-width: 520px) { .stage { aspect-ratio: 4 / 3; } .send { font-size: 12px; padding: 4px 8px; } }
    `,
  ],
})
export class DnsRouteComponent {
  readonly options = OPTIONS
  readonly picked = signal<RouteKey>('route')
  readonly option = computed(() => OPTIONS.find((o) => o.key === this.picked()) ?? OPTIONS[0])
  readonly has3d = signal(false)
  readonly busy = signal(false)
  readonly result = signal<Outcome | null>(null)
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage')
  private scene?: HomelabScene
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
        const { createHomelabScene } = await import('./homelab-scene')
        if (this.destroyed) return
        this.has3d.set(true)
        const scene = await createHomelabScene(
          this.stage().nativeElement,
          '3D view: a phone on cellular, a cell tower, the internet, and the home router, Mac mini and Pi-hole. A packet shows where the DNS query goes.',
        )
        if (this.destroyed) return scene.dispose()
        this.scene = scene
      } catch {
        this.has3d.set(false)
      }
    })
  }

  pick(key: RouteKey) {
    this.picked.set(key)
    this.result.set(null)
    this.scene?.reset()
  }

  send() {
    if (!this.scene || this.busy()) return
    this.busy.set(true)
    this.result.set(null)
    this.scene.route(this.picked(), (o) => {
      this.result.set(o)
      this.busy.set(false)
    })
  }
}
