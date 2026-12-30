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
import type { BackupScene, Outcome, RunKey } from './backup-scene'

type StepState = 'ok' | 'fail' | 'skip' | 'warn'

interface Step {
  line: string
  state: StepState
  note: string
}

interface Story {
  key: RunKey
  label: string
  steps: Step[]
  result: string
  tone: 'ok' | 'bad' | 'alert'
  note: string
}

const STORIES: Story[] = [
  {
    key: 'ok',
    label: 'A good night',
    steps: [
      { line: 'ExecStartPre: sqlite3 kuma.db ".backup kuma-snapshot.db"', state: 'ok', note: 'clean copy of the Kuma database' },
      { line: 'ExecStart: restic backup ~/homelab', state: 'ok', note: 'only changed data, encrypted, sent to B2' },
      { line: 'ExecStart: restic forget --prune ...', state: 'ok', note: 'keeps 7 daily, 4 weekly, 6 monthly' },
      { line: 'ExecStartPost: curl <push URL>', state: 'ok', note: 'Kuma replies {"ok":true}' },
    ],
    result: 'Kuma monitor: Up. No alert.',
    tone: 'ok',
    note: 'The push monitor stays green for 25 hours. The next good night resets the clock.',
  },
  {
    key: 'fail',
    label: 'B2 cannot be reached',
    steps: [
      { line: 'ExecStartPre: sqlite3 kuma.db ".backup kuma-snapshot.db"', state: 'ok', note: 'works, it is local' },
      { line: 'ExecStart: restic backup ~/homelab', state: 'fail', note: 'exits with an error' },
      { line: 'ExecStart: restic forget --prune ...', state: 'skip', note: 'systemd stops at the first failed ExecStart' },
      { line: 'ExecStartPost: curl <push URL>', state: 'skip', note: 'runs only after a good start' },
    ],
    result: 'Kuma monitor: Down about 1 hour later. ntfy alert to the phone.',
    tone: 'alert',
    note: 'Kuma waits 25 hours from the last good push (the night before), so the alert comes about an hour after the failed run. The same happens if the server is off all night.',
  },
  {
    key: 'restore',
    label: 'Restore test',
    steps: [
      { line: 'restic restore latest --target /tmp/restore-test', state: 'ok', note: 'downloaded and decrypted on the server' },
      { line: 'diff -r /tmp/restore-test/... ~/homelab', state: 'warn', note: '4 files differ' },
      { line: 'pihole-FTL.db-wal/-shm, kuma.db-wal/-shm', state: 'ok', note: 'SQLite temp files, they change every few seconds' },
    ],
    result: 'Restore works. All config files match.',
    tone: 'ok',
    note: 'A backup that you never restored is only a hope. Run this test once now, and again after big changes.',
  },
]

@Component({
  selector: 'blog-backup-run',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="header">
        <span class="title">One night of restic-backup.service</span>
        <span class="subtitle">What runs, and who finds out when it fails</span>
      </div>

      <div class="tabs">
        @for (s of stories; track s.key) {
          <button type="button" [class.active]="s.key === picked()" [disabled]="busy()" (click)="pick(s.key)">{{ s.label }}</button>
        }
      </div>

      <div class="stage" #stage [hidden]="!has3d()">
        <div class="controls">
          <button type="button" class="send" [disabled]="busy()" (click)="play()">{{ picked() === 'restore' ? 'Restore' : 'Run the backup' }}</button>
        </div>
        @if (result(); as r) {
          <div class="result3d" [class.bad]="r.tone === 'bad'" [class.alert]="r.tone === 'alert'">{{ r.screen.replace('\n', ' - ') }}</div>
        }
      </div>

      <ol class="steps">
        @for (st of story().steps; track st.line) {
          <li [class]="st.state">
            <span class="mark">{{ mark(st.state) }}</span>
            <code>{{ st.line }}</code>
            <span class="why">{{ st.note }}</span>
          </li>
        }
      </ol>

      <div class="result" [class]="story().tone"><b>{{ story().result }}</b></div>
      <p class="note">{{ story().note }}</p>
    </div>
  `,
  styles: [
    `
      :host { display: block; text-align: left; color: #e6edf3;
        font: 16px/1.6 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
      .card { background: #161b22; border: 1px solid #30363d; border-radius: 14px;
        padding: 20px; margin: 22px 0; display: grid; gap: 14px; min-width: 0; }
      .header { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
      .title { font-size: 15px; font-weight: 700; }
      .subtitle { color: #9aa7b5; font-size: 13px; }
      .tabs { display: flex; flex-wrap: wrap; gap: 6px; }
      button { flex: 1 1 auto; min-width: 0; font: inherit; font-size: 13px;
        color: #9aa7b5; background: #0b0f16; border: 1px solid #30363d; border-radius: 8px;
        padding: 6px 10px; cursor: pointer; white-space: nowrap; }
      button.active { color: #e6edf3; border-color: #7c9cff; background: #1b2235; }
      .steps { list-style: none; margin: 0; padding: 14px; display: grid; gap: 8px;
        background: #0b0f16; border: 1px solid #30363d; border-radius: 10px; }
      .steps li { display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 0 8px; font-size: 13px; }
      .steps code { font: 12.5px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: #e6edf3; overflow-wrap: anywhere; }
      .steps .why { grid-column: 2; color: #9aa7b5; }
      .mark { font-weight: 800; text-align: center; }
      li.ok .mark { color: #5ad19a; }
      li.fail .mark { color: #ff8a5c; }
      li.warn .mark { color: #f2c46d; }
      li.skip .mark { color: #4b5563; }
      li.skip code, li.skip .why { color: #4b5563; text-decoration: line-through; }
      .result { font-size: 14px; border-radius: 8px; padding: 8px 12px; border: 1px solid; }
      .result.ok { color: #5ad19a; background: #10241a; border-color: #235a3c; }
      .result.alert { color: #f2c46d; background: #241f10; border-color: #5a4a20; }
      .result.bad { color: #ff8a5c; background: #241812; border-color: #5a3420; }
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
export class BackupRunComponent {
  readonly stories = STORIES
  readonly picked = signal<RunKey>('ok')
  readonly story = computed(() => STORIES.find((s) => s.key === this.picked()) ?? STORIES[0])

  readonly has3d = signal(false)
  readonly busy = signal(false)
  readonly result = signal<Outcome | null>(null)
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage')
  private scene?: BackupScene
  private destroyed = false

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true
      this.scene?.dispose()
    })
    // Browser-only: three.js loads after first render. Without WebGL the
    // stage stays hidden and the step list below is the whole widget.
    afterNextRender(async () => {
      try {
        const { createBackupScene } = await import('./backup-scene')
        if (this.destroyed) return
        this.has3d.set(true)
        const scene = await createBackupScene(
          this.stage().nativeElement,
          '3D view: Uptime Kuma and the Mac mini at home, the router, the internet, a Backblaze B2 bucket and a phone. Run a backup, make it fail, or restore.',
        )
        if (this.destroyed) return scene.dispose()
        this.scene = scene
      } catch {
        this.has3d.set(false)
      }
    })
  }

  play() {
    if (!this.scene || this.busy()) return
    this.busy.set(true)
    this.result.set(null)
    this.scene.play(this.picked(), (o) => {
      this.result.set(o)
      this.busy.set(false)
    })
  }

  pick(key: RunKey) {
    this.picked.set(key)
    this.result.set(null)
    this.scene?.reset()
  }

  mark(s: StepState): string {
    return s === 'ok' ? '✓' : s === 'fail' ? '✗' : s === 'warn' ? '!' : '-'
  }
}
