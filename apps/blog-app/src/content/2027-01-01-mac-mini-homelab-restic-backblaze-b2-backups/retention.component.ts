import { Component, computed, signal, ViewEncapsulation } from '@angular/core'

// Which snapshots `restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6`
// keeps, for one backup per night. Same rules as restic 0.16+: newest first,
// one snapshot per day / ISO week / month, and if a rule still has budget left
// at the end, the oldest snapshot is kept too.

type Reason = 'daily' | 'weekly' | 'monthly' | 'oldest'

interface Snap {
  date: Date
  reasons: Reason[]
}

const START = Date.UTC(2026, 11, 30) // first backup: Dec 30
const DAY = 86_400_000
const RULES: { reason: Exclude<Reason, 'oldest'>; n: number; key: (d: Date) => string }[] = [
  { reason: 'daily', n: 7, key: (d) => d.toISOString().slice(0, 10) },
  { reason: 'weekly', n: 4, key: isoWeek },
  { reason: 'monthly', n: 6, key: (d) => d.toISOString().slice(0, 7) },
]

function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const y = t.getUTCFullYear()
  return `${y}-W${Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / DAY + 1) / 7)}`
}

function forget(days: number): Snap[] {
  const snaps: Snap[] = Array.from({ length: days }, (_, i) => ({ date: new Date(START + i * DAY), reasons: [] }))
  const newestFirst = [...snaps].reverse()
  for (const rule of RULES) {
    let left = rule.n
    let last = ''
    for (const s of newestFirst) {
      const k = rule.key(s.date)
      if (left > 0 && k !== last) {
        s.reasons.push(rule.reason)
        left--
      }
      last = k
    }
    if (left > 0 && !snaps[0].reasons.includes('oldest')) snaps[0].reasons.push('oldest')
  }
  return snaps
}

const fmt = (d: Date) => d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

@Component({
  selector: 'blog-retention',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="header">
        <span class="title">What does --keep-daily 7 --keep-weekly 4 --keep-monthly 6 keep?</span>
        <span class="subtitle">One backup every night, starting Dec 30</span>
      </div>

      <label class="slider">
        <span>Nights of backups: <b>{{ days() }}</b></span>
        <input type="range" min="1" max="400" [value]="days()" (input)="days.set(+$any($event.target).value)" aria-label="Nights of backups" />
      </label>

      <div class="grid" role="img" [attr.aria-label]="summary()">
        @for (s of snaps(); track s.date.getTime()) {
          <span class="cell" [class]="s.reasons[0] ?? 'gone'" [title]="label(s)"></span>
        }
      </div>

      <div class="legend">
        <span><i class="daily"></i>daily</span>
        <span><i class="weekly"></i>weekly</span>
        <span><i class="monthly"></i>monthly</span>
        <span><i class="oldest"></i>oldest (rule not full yet)</span>
        <span><i class="gone"></i>removed by prune</span>
      </div>

      <div class="result"><b>{{ summary() }}</b></div>

      <ul class="kept">
        @for (s of kept(); track s.date.getTime()) {
          <li><span>{{ fmt(s.date) }}</span><span class="why">{{ s.reasons.join(', ') }}</span></li>
        }
      </ul>
    </div>
  `,
  styles: [
    `
      :host { display: block; text-align: left; color: #e6edf3;
        font: 16px/1.6 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
      .card { background: #161b22; border: 1px solid #30363d; border-radius: 14px;
        padding: 20px; margin: 22px 0; display: grid; gap: 14px; }
      .header { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
      .title { font-size: 15px; font-weight: 700; overflow-wrap: anywhere; }
      .subtitle { color: #9aa7b5; font-size: 13px; }
      .slider { display: grid; gap: 6px; font-size: 14px; }
      input[type='range'] { width: 100%; accent-color: #7c9cff; }
      .grid { display: flex; flex-wrap: wrap; gap: 3px; background: #0b0f16;
        border: 1px solid #30363d; border-radius: 10px; padding: 12px; }
      .cell, .legend i { width: 10px; height: 10px; border-radius: 2px; display: inline-block; flex: none; }
      .daily { background: #5ad19a; }
      .weekly { background: #7c9cff; }
      .monthly { background: #c792ea; }
      .oldest { background: #f2c46d; }
      .gone { background: #2a313b; }
      .legend { display: flex; flex-wrap: wrap; gap: 6px 14px; color: #9aa7b5; font-size: 13px; }
      .legend span { display: inline-flex; align-items: center; gap: 6px; }
      .result { font-size: 14px; border-radius: 8px; padding: 8px 12px; border: 1px solid #235a3c;
        color: #5ad19a; background: #10241a; }
      .kept { list-style: none; margin: 0; padding: 0; display: grid;
        grid-template-columns: 1fr 1fr; gap: 2px 24px; font-size: 13px; }
      @media (max-width: 520px) { .kept { grid-template-columns: 1fr; } }
      .kept li { display: flex; justify-content: space-between; gap: 10px;
        border-bottom: 1px solid #222a35; padding: 2px 0; }
      .why { color: #9aa7b5; text-align: right; }
    `,
  ],
})
export class RetentionComponent {
  readonly fmt = fmt
  readonly days = signal(60)
  readonly snaps = computed(() => forget(this.days()))
  readonly kept = computed(() => this.snaps().filter((s) => s.reasons.length).reverse())
  readonly summary = computed(() => {
    const kept = this.kept()
    const oldest = kept[kept.length - 1].date
    const back = Math.round((START + (this.days() - 1) * DAY - oldest.getTime()) / DAY)
    return `Keeps ${kept.length} of ${this.days()} snapshots. The oldest restore point is ${back} ${back === 1 ? 'day' : 'days'} back (${fmt(oldest)}).`
  })

  label(s: Snap): string {
    return `${fmt(s.date)}: ${s.reasons.length ? s.reasons.join(', ') : 'removed'}`
  }
}
