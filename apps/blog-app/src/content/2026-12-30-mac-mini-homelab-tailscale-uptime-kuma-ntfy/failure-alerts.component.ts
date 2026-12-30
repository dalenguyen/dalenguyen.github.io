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
import type { FailKey, HomelabScene, Outcome } from './homelab-scene'

type State = 'up' | 'down' | 'unknown'

interface Failure {
  key: FailKey
  label: string
  monitors: Record<string, State>
  alert: 'yes' | 'late' | 'no'
  alertText: string
  note: string
}

const MONITORS = ['Pi-hole DNS', 'Pi-hole web', 'Router', 'Internet']

const FAILURES: Failure[] = [
  {
    key: 'pihole',
    label: 'Pi-hole container stops',
    monitors: { 'Pi-hole DNS': 'down', 'Pi-hole web': 'down', Router: 'up', Internet: 'up' },
    alert: 'yes',
    alertText: 'Alert within about a minute',
    note: 'The server and the internet still work, so Uptime Kuma reaches ntfy.sh and the phone gets the alert. Tailscale devices cannot look up names until Pi-hole is back.',
  },
  {
    key: 'internet',
    label: 'Internet goes down',
    monitors: { 'Pi-hole DNS': 'down', 'Pi-hole web': 'up', Router: 'up', Internet: 'down' },
    alert: 'late',
    alertText: 'Down alert can fail - up alert when it is back',
    note: 'Pi-hole cannot ask the internet for google.com, so the DNS monitor fails too. Uptime Kuma sees it, but it needs the internet to reach ntfy.sh.',
  },
  {
    key: 'router',
    label: 'Router goes down',
    monitors: { 'Pi-hole DNS': 'down', 'Pi-hole web': 'up', Router: 'down', Internet: 'down' },
    alert: 'late',
    alertText: 'Down alert can fail - up alert when it is back',
    note: 'Same as an internet outage, and the Router monitor shows where the problem is.',
  },
  {
    key: 'server',
    label: 'Whole server is off',
    monitors: { 'Pi-hole DNS': 'unknown', 'Pi-hole web': 'unknown', Router: 'unknown', Internet: 'unknown' },
    alert: 'no',
    alertText: 'No alert',
    note: 'Uptime Kuma runs on the same server, so nothing is left to check or to send. To catch this, something outside the house must watch the server.',
  },
]

@Component({
  selector: 'blog-failure-alerts',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="header">
        <span class="title">Something breaks. Does my phone know?</span>
        <span class="subtitle">Uptime Kuma on the Mac mini, alerts through ntfy.sh</span>
      </div>

      <div class="tabs">
        @for (f of failures; track f.key) {
          <button type="button" [class.active]="f.key === picked()" [disabled]="busy()" (click)="pick(f.key)">{{ f.label }}</button>
        }
      </div>

      <div class="stage" #stage [hidden]="!has3d()">
        <div class="controls">
          <button type="button" class="send" [disabled]="busy()" (click)="send()">Break it</button>
        </div>
        @if (result(); as r) {
          <div class="result3d" [class.bad]="r.tone === 'bad'" [class.alert]="r.tone === 'alert'">{{ r.screen.replace('\n', ' - ') }}</div>
        }
      </div>

      <div class="monitors">
        @for (m of monitors; track m) {
          <div class="monitor">
            <span class="dot" [class]="failure().monitors[m]"></span>
            <span>{{ m }}</span>
            <span class="state">{{ stateLabel(failure().monitors[m]) }}</span>
          </div>
        }
      </div>

      <div class="result" [class]="failure().alert"><b>{{ failure().alertText }}</b></div>

      <p class="note">{{ failure().note }}</p>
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
      .monitors { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px;
        background: #0b0f16; border: 1px solid #30363d; border-radius: 10px; padding: 14px; }
      @media (max-width: 520px) { .monitors { grid-template-columns: 1fr; } }
      .monitor { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; }
      .state { margin-left: auto; color: #9aa7b5; font-weight: 400; font-size: 13px; }
      .dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
      .dot.up { background: #5ad19a; }
      .dot.down { background: #ff8a5c; }
      .dot.unknown { background: #4b5563; }
      .result { font-size: 14px; border-radius: 8px; padding: 8px 12px; border: 1px solid; }
      .result.yes { color: #5ad19a; background: #10241a; border-color: #235a3c; }
      .result.late { color: #f2c46d; background: #241f10; border-color: #5a4a20; }
      .result.no { color: #ff8a5c; background: #241812; border-color: #5a3420; }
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
export class FailureAlertsComponent {
  readonly failures = FAILURES
  readonly monitors = MONITORS
  readonly picked = signal<FailKey>('pihole')
  readonly failure = computed(() => FAILURES.find((f) => f.key === this.picked()) ?? FAILURES[0])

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
          '3D view: the home router, Mac mini with Uptime Kuma, Pi-hole, the internet and a phone. Break one part and see if the alert reaches the phone.',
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
    this.scene.failure(this.picked(), (o) => {
      this.result.set(o)
      this.busy.set(false)
    })
  }

  pick(key: FailKey) {
    this.picked.set(key)
    this.result.set(null)
    this.scene?.reset()
  }

  stateLabel(s: State): string {
    return s === 'up' ? 'up' : s === 'down' ? 'down' : 'not checked'
  }
}
