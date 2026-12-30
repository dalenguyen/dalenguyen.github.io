import { Component, computed, signal, ViewEncapsulation } from '@angular/core'

type Verdict = 'good' | 'ok' | 'bad'

interface Choice {
  key: string
  label: string
  verdict: Verdict
  where: string
  covers: string
  setup: string
  ifDown: string
  note: string
}

const VERDICTS: Record<Verdict, { text: string; color: string }> = {
  good: { text: 'What I use', color: '#5ad19a' },
  ok: { text: 'Works', color: '#7c9cff' },
  bad: { text: 'Do not use', color: '#ff6b6b' },
}

const CHOICES: Choice[] = [
  {
    key: 'device',
    label: 'Each device',
    verdict: 'good',
    where: 'The network settings of each laptop or phone',
    covers: 'Only the devices you change',
    setup: 'About 2 minutes per device',
    ifDown: 'Only those devices lose DNS',
    note: 'Slow to roll out, but a problem with the Mac mini stays small.',
  },
  {
    key: 'dhcp',
    label: 'Router DHCP page',
    verdict: 'ok',
    where: 'The DNS field on the router’s DHCP or LAN page',
    covers: 'Every device, after it renews its address',
    setup: 'One field on the router',
    ifDown: 'Every device loses DNS',
    note: 'This is the field that tells your devices which DNS server to use. Not every router has it.',
  },
  {
    key: 'pihole-dhcp',
    label: 'Pi-hole does DHCP',
    verdict: 'ok',
    where: 'Turn off DHCP on the router, turn it on in Pi-hole',
    covers: 'Every device, with its own name in the Query Log',
    setup: 'Two settings, plus host networking for the Docker container',
    ifDown: 'Every device loses DNS, and new devices get no IP address',
    note: 'The best coverage, but now your whole network depends on the Mac mini.',
  },
  {
    key: 'wan',
    label: 'Router internet (WAN) DNS',
    verdict: 'bad',
    where: 'The DNS field on the router’s internet or WAN page',
    covers: 'The router’s own lookups to the internet - not your devices',
    setup: 'One field, and it saves without a warning',
    ifDown: 'Not the point: my server went offline while Pi-hole was still running',
    note: 'This is the field I changed. Replies to the server went the wrong way until I set it to a public DNS server, 1.1.1.1.',
  },
]

@Component({
  selector: 'blog-dns-choice',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="header">
        <span class="title">Where do you point DNS at Pi-hole?</span>
        <span class="subtitle">pick one</span>
      </div>

      <div class="tabs">
        @for (c of choices; track c.key) {
          <button type="button" [class.active]="c.key === picked()" (click)="picked.set(c.key)">
            <span class="dot" [style.background]="verdicts[c.verdict].color"></span>{{ c.label }}
          </button>
        }
      </div>

      <div class="detail" [style.border-color]="verdicts[choice().verdict].color">
        <span class="badge" [style.color]="verdicts[choice().verdict].color">{{ verdicts[choice().verdict].text }}</span>
        <dl>
          <dt>Where</dt><dd>{{ choice().where }}</dd>
          <dt>Covers</dt><dd>{{ choice().covers }}</dd>
          <dt>Setup</dt><dd>{{ choice().setup }}</dd>
          <dt>If the Mac mini is down</dt><dd>{{ choice().ifDown }}</dd>
        </dl>
        <p class="note">{{ choice().note }}</p>
      </div>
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
        padding: 6px 10px; cursor: pointer; display: inline-flex; align-items: center;
        justify-content: center; gap: 6px; }
      button.active { color: #e6edf3; border-color: #7c9cff; background: #1b2235; }
      .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
      .detail { background: #0b0f16; border: 1px solid; border-radius: 10px; padding: 14px 16px; }
      .badge { font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
      dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 14px; margin: 10px 0; font-size: 14px; }
      dt { color: #9aa7b5; }
      dd { margin: 0; }
      .note { margin: 0; color: #9aa7b5; font-size: 13px; }
      @media (max-width: 520px) { dl { grid-template-columns: 1fr; } dd { margin-bottom: 6px; } }
    `,
  ],
})
export class DnsChoiceComponent {
  readonly choices = CHOICES
  readonly verdicts = VERDICTS
  readonly picked = signal('device')
  readonly choice = computed(() => CHOICES.find((c) => c.key === this.picked()) ?? CHOICES[0])
}
