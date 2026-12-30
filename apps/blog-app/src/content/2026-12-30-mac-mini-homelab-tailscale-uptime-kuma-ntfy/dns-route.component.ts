import { Component, computed, signal, ViewEncapsulation } from '@angular/core'

interface Hop {
  label: string
  ok?: boolean
  bad?: boolean
}

interface Option {
  key: string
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
          <button type="button" [class.active]="o.key === picked()" (click)="picked.set(o.key)">{{ o.label }}</button>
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
    `,
  ],
})
export class DnsRouteComponent {
  readonly options = OPTIONS
  readonly picked = signal('route')
  readonly option = computed(() => OPTIONS.find((o) => o.key === this.picked()) ?? OPTIONS[0])
}
