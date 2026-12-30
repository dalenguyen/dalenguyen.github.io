import { Component, computed, signal, ViewEncapsulation } from '@angular/core'

type State = 'up' | 'down' | 'unknown'

interface Failure {
  key: string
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
          <button type="button" [class.active]="f.key === picked()" (click)="picked.set(f.key)">{{ f.label }}</button>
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
    `,
  ],
})
export class FailureAlertsComponent {
  readonly failures = FAILURES
  readonly monitors = MONITORS
  readonly picked = signal('pihole')
  readonly failure = computed(() => FAILURES.find((f) => f.key === this.picked()) ?? FAILURES[0])

  stateLabel(s: State): string {
    return s === 'up' ? 'up' : s === 'down' ? 'down' : 'not checked'
  }
}
