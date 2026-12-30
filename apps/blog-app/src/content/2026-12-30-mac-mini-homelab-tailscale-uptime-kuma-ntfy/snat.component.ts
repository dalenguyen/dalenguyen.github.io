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
import type { HomelabScene, Outcome } from './homelab-scene'

interface Hop {
  label: string
  source: string
  changed?: boolean
}

@Component({
  selector: 'blog-snat',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="header">
        <span class="title">Who does Pi-hole think is asking?</span>
        <span class="subtitle">One DNS query from the phone, hop by hop</span>
      </div>

      <label class="toggle">
        <input type="checkbox" [checked]="snat()" [disabled]="busy()" (change)="toggle()" />
        <span><code>--snat-subnet-routes</code> = <b>{{ snat() ? 'true (default)' : 'false' }}</b></span>
      </label>

      <div class="stage" #stage [hidden]="!has3d()">
        <div class="controls">
          <button type="button" class="send" [disabled]="busy()" (click)="send()">Send a query from the phone</button>
        </div>
        @if (result(); as r) {
          <div class="result3d" [class.bad]="r.tone === 'bad'" [class.alert]="r.tone === 'alert'">{{ r.screen.replace('\n', ': ') }}</div>
        }
      </div>

      <ol class="hops">
        @for (h of hops(); track h.label) {
          <li>
            <span class="label">{{ h.label }}</span>
            <span class="source" [class.changed]="h.changed">from {{ h.source }}</span>
          </li>
        }
      </ol>

      <div class="result" [class.yes]="!snat()">
        Query Log client: <b>{{ hops()[hops().length - 1].source }}</b>
      </div>

      <p class="note">
        {{ snat()
          ? 'Tailscale gives the query the server’s own address, and Docker passes it in from its gateway. Every Tailscale device looks like the same client.'
          : 'Tailscale keeps the phone’s address. Each device shows up by its own 100.x address, and you can give it a name.' }}
      </p>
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
      .toggle { display: flex; align-items: center; gap: 10px; font-size: 14px; cursor: pointer; }
      .toggle input { width: 18px; height: 18px; accent-color: #7c9cff; }
      code { font-size: 13px; background: #0b0f16; border: 1px solid #30363d; border-radius: 6px; padding: 1px 6px; }
      .hops { margin: 0; padding: 14px 14px 14px 34px; background: #0b0f16; border: 1px solid #30363d;
        border-radius: 10px; display: grid; gap: 8px; font-size: 14px; }
      .hops li { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .label { font-weight: 600; }
      .source { color: #9aa7b5; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
      .source.changed { color: #ff8a5c; }
      .result { font-size: 14px; border-radius: 8px; padding: 8px 12px; color: #ff8a5c;
        background: #241812; border: 1px solid #5a3420; }
      .result.yes { color: #5ad19a; background: #10241a; border-color: #235a3c; }
      .note { margin: 0; color: #9aa7b5; font-size: 14px; }
      .stage { position: relative; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden;
        background: linear-gradient(#e9f1f7, #cfe0ee); border: 1px solid #30363d; }
      .stage[hidden] { display: none; }
      .stage canvas { display: block; width: 100%; height: 100%; }
      .controls { position: absolute; top: 10px; left: 10px; right: 10px; display: flex; flex-wrap: wrap; gap: 6px; }
      .send { flex: 0 1 auto; background: #14213a; color: #f7f7f2; border: 1px solid #14213a; border-radius: 8px;
        font: inherit; font-size: 13px; font-weight: 600; padding: 6px 10px; cursor: pointer; }
      .send:disabled { opacity: 0.55; cursor: default; }
      .result3d { position: absolute; left: 10px; bottom: 10px; font-size: 13px; font-weight: 700; color: #fff;
        background: #25b36b; border-radius: 8px; padding: 4px 10px; }
      .result3d.bad { background: #e23d3d; }
      .result3d.alert { background: #ffc62e; color: #14213a; }
      @media (max-width: 520px) { .stage { aspect-ratio: 4 / 3; } .send { font-size: 12px; padding: 4px 8px; } }
    `,
  ],
})
export class SnatComponent {
  readonly snat = signal(true)
  readonly hops = computed<Hop[]>(() =>
    this.snat()
      ? [
          { label: 'Phone sends the query', source: '100.99.x.x' },
          { label: 'Tailscale on the server (SNAT)', source: '192.168.1.50', changed: true },
          { label: 'Docker into the Pi-hole container', source: '172.18.0.1', changed: true },
        ]
      : [
          { label: 'Phone sends the query', source: '100.99.x.x' },
          { label: 'Tailscale on the server', source: '100.99.x.x' },
          { label: 'Docker into the Pi-hole container', source: '100.99.x.x' },
        ],
  )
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
    // stage stays hidden and the 2D widget below is the whole widget.
    afterNextRender(async () => {
      try {
        const { createHomelabScene } = await import('./homelab-scene')
        if (this.destroyed) return
        this.has3d.set(true)
        const scene = await createHomelabScene(
          this.stage().nativeElement,
          '3D view: a DNS query travels from the phone through Tailscale to the Mac mini and into the Pi-hole container. A tag above it shows its source address.',
        )
        if (this.destroyed) return scene.dispose()
        this.scene = scene
      } catch {
        this.has3d.set(false)
      }
    })
  }

  send() {
    if (!this.scene || this.busy()) return
    this.busy.set(true)
    this.result.set(null)
    this.scene.snat(this.snat(), (o) => {
      this.result.set(o)
      this.busy.set(false)
    })
  }

  toggle() {
    this.snat.set(!this.snat())
    this.result.set(null)
    this.scene?.reset()
  }
}
