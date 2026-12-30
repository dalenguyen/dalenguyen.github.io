import { Component, OnDestroy, computed, signal, ViewEncapsulation } from '@angular/core'

interface PipelineStep {
  label: string
  title: string
  code: string
  desc: string
  phase: 'inbound' | 'queue' | 'agent' | 'output'
}

const STEPS: PipelineStep[] = [
  {
    label: 'Webhook',
    title: '1 · GitHub sends the webhook',
    code: 'POST /api/webhooks/github\nX-Hub-Signature-256: sha256=…\nX-GitHub-Delivery: <uuid>',
    desc: 'GitHub fires a webhook for every issue comment or PR review event. The endpoint has ~10 seconds to return 200 — not enough time to run an agent.',
    phase: 'inbound',
  },
  {
    label: 'Verify & parse',
    title: '2 · HMAC verify + @mention parse',
    code: 'verifyHmac(req, process.env.WEBHOOK_SECRET)\n// → throws 401 on mismatch\nconst mention = parseMention(payload)\n// "@codemagpieai create"',
    desc: 'Reject any request that fails the HMAC check — no valid secret, no run. Then parse which agent was mentioned and what action it should take.',
    phase: 'inbound',
  },
  {
    label: 'Persist & enqueue',
    title: '3 · Write run state + enqueue job',
    code: 'await db.set(`runs/${runId}`, { status: "queued", … })\nawait pubsub.publish(JOB_TOPIC, { runId })\nres.sendStatus(200)  // ← immediately',
    desc: 'Persist the run to Firestore so it survives a worker crash, then drop a job on Pub/Sub and return 200 to GitHub right away. The heavy work happens out-of-band.',
    phase: 'queue',
  },
  {
    label: 'Quota check',
    title: '4 · Quota enforcement before dispatch',
    code: 'const count = await runsThisHour(uid)\nif (count >= QUOTA) {\n  await postComment(issue, "Rate limit reached.")\n  return\n}',
    desc: 'The Pub/Sub push endpoint enforces per-user rate limits before spending a single token. Enforce it here — not inside the agent — so a quota rejection is cheap.',
    phase: 'queue',
  },
  {
    label: 'Agent run',
    title: '5 · Claude Agent SDK drives the loop',
    code: 'const run = query({\n  model: process.env.ANTHROPIC_MODEL,\n  mcpServers: { workspace: fsTools },\n  maxTurns: 40,\n})\nfor await (const msg of run) { … }',
    desc: 'The SDK calls the model, executes tool calls, feeds results back, and repeats — you never write that loop yourself. maxTurns caps runaway agents before they exhaust budget.',
    phase: 'agent',
  },
  {
    label: 'Git + PR',
    title: '6 · Push branch and open PR',
    code: 'await git.push("origin", `codemagpie/${runId}`)\nawait github.createPullRequest({\n  head: `codemagpie/${runId}`,\n  body: result.summary,\n})',
    desc: 'After the run finishes, push to a dedicated branch (never the user\'s branch) and open the PR with the agent\'s summary as the body. The run is complete.',
    phase: 'output',
  },
]

const PHASE_COLORS: Record<PipelineStep['phase'], string> = {
  inbound: '#7c9cff',
  queue: '#ff8a5c',
  agent: '#5ad19a',
  output: '#c084fc',
}

const PHASE_LABELS: Record<PipelineStep['phase'], string> = {
  inbound: 'inbound',
  queue: 'queue',
  agent: 'agent SDK',
  output: 'output',
}

@Component({
  selector: 'blog-agent-pipeline',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="header">
        <span class="title">GitHub coding agent — request lifecycle</span>
        <span class="counter">Step {{ idx() + 1 }} / {{ steps.length }}</span>
      </div>

      <div class="stepper">
        @for (s of steps; track s.label; let i = $index) {
          <button
            class="seg"
            [class.active]="i === idx()"
            [class.done]="i < idx()"
            [style.--phase-color]="phaseColor(s.phase)"
            (click)="go(i)"
            [attr.aria-current]="i === idx() ? 'step' : null"
          >
            <span class="dot">{{ i + 1 }}</span>
            <span class="seg-label">{{ s.label }}</span>
          </button>
        }
      </div>

      <div class="body">
        <div class="panel">
          <div class="panel-header">
            <p class="panel-title">{{ step().title }}</p>
            <span class="phase-badge" [style.background]="phaseColor(step().phase) + '22'" [style.color]="phaseColor(step().phase)">
              {{ phaseLabel(step().phase) }}
            </span>
          </div>
          <pre class="code">{{ step().code }}</pre>
          <p class="desc">{{ step().desc }}</p>
        </div>

        <div class="pipeline-vis">
          @for (s of steps; track s.label; let i = $index) {
            <div class="pipe-node" [class.active]="i === idx()" [class.done]="i < idx()" [style.--c]="phaseColor(s.phase)">
              <span class="pipe-dot"></span>
              <span class="pipe-label">{{ s.label }}</span>
            </div>
            @if (i < steps.length - 1) {
              <div class="pipe-arrow" [class.done]="i < idx()"></div>
            }
          }
        </div>
      </div>

      <div class="controls">
        <button class="btn" (click)="prev()" [disabled]="idx() === 0">‹ Prev</button>
        <button class="btn play" (click)="togglePlay()">{{ playing() ? '❚❚ Pause' : '▶ Play' }}</button>
        <button class="btn" (click)="next()" [disabled]="idx() === steps.length - 1">Next ›</button>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        text-align: left;
        color: #e6edf3;
        font: 15px/1.6 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      }
      .card {
        background: #161b22;
        border: 1px solid #30363d;
        border-radius: 14px;
        padding: 20px;
        margin: 22px 0;
        display: grid;
        gap: 16px;
      }
      .header {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 10px;
        flex-wrap: wrap;
      }
      .title {
        font-size: 15px;
        font-weight: 700;
      }
      .counter {
        font-size: 12px;
        color: #9aa7b5;
        font-variant-numeric: tabular-nums;
      }
      .stepper {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
      }
      .seg {
        flex: 1 1 0;
        min-width: 80px;
        display: flex;
        align-items: center;
        gap: 6px;
        background: #0b0f16;
        border: 1px solid #30363d;
        border-radius: 9px;
        padding: 6px 8px;
        cursor: pointer;
        color: #9aa7b5;
        font: inherit;
        font-size: 12px;
        transition: all 0.15s;
      }
      .seg:hover {
        border-color: #4a5568;
      }
      .seg .dot {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: #21262d;
        font-size: 10px;
        font-weight: 700;
        flex-shrink: 0;
      }
      .seg.done {
        color: #cdd6e0;
      }
      .seg.done .dot {
        background: #2ea04326;
        color: #5ad19a;
      }
      .seg.active {
        border-color: var(--phase-color, #7c9cff);
        color: #e6edf3;
        background: color-mix(in srgb, var(--phase-color, #7c9cff) 12%, transparent);
      }
      .seg.active .dot {
        background: var(--phase-color, #7c9cff);
        color: #08111f;
      }
      .body {
        display: grid;
        grid-template-columns: 1fr 160px;
        gap: 16px;
        align-items: start;
      }
      @media (max-width: 580px) {
        .body { grid-template-columns: 1fr; }
        .pipeline-vis { flex-direction: row; flex-wrap: wrap; }
      }
      .panel-header {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 8px;
        flex-wrap: wrap;
      }
      .panel-title {
        margin: 0;
        font-size: 14px;
        font-weight: 700;
        color: #e6edf3;
      }
      .phase-badge {
        font-size: 11px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 20px;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        white-space: nowrap;
      }
      .code {
        background: #0b0f16;
        border: 1px solid #30363d;
        border-radius: 8px;
        padding: 10px 12px;
        margin: 0 0 10px;
        font-family: 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace;
        font-size: 11.5px;
        line-height: 1.55;
        color: #cdd6e0;
        white-space: pre-wrap;
        word-break: break-word;
        overflow-x: auto;
      }
      .desc {
        margin: 0;
        font-size: 13px;
        color: #9aa7b5;
        line-height: 1.6;
      }
      /* vertical pipeline visualization */
      .pipeline-vis {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0;
        padding: 4px 0;
      }
      .pipe-node {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 5px 0;
        width: 100%;
      }
      .pipe-dot {
        width: 12px;
        height: 12px;
        border-radius: 50%;
        border: 2px solid #30363d;
        background: #0b0f16;
        flex-shrink: 0;
        transition: all 0.2s;
      }
      .pipe-node.done .pipe-dot {
        background: #5ad19a;
        border-color: #5ad19a;
      }
      .pipe-node.active .pipe-dot {
        background: var(--c, #7c9cff);
        border-color: var(--c, #7c9cff);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--c, #7c9cff) 25%, transparent);
      }
      .pipe-label {
        font-size: 11.5px;
        color: #6b7a8a;
        transition: color 0.2s;
      }
      .pipe-node.done .pipe-label {
        color: #9aa7b5;
      }
      .pipe-node.active .pipe-label {
        color: var(--c, #7c9cff);
        font-weight: 600;
      }
      .pipe-arrow {
        width: 2px;
        height: 18px;
        background: #30363d;
        margin-left: 5px;
        transition: background 0.2s;
      }
      .pipe-arrow.done {
        background: #5ad19a44;
      }
      .controls {
        display: flex;
        gap: 8px;
        justify-content: flex-end;
      }
      .btn {
        background: #21262d;
        border: 1px solid #30363d;
        border-radius: 8px;
        color: #e6edf3;
        font: inherit;
        font-size: 13px;
        font-weight: 600;
        padding: 7px 14px;
        cursor: pointer;
        transition: all 0.15s;
      }
      .btn:hover:not(:disabled) {
        border-color: #7c9cff;
      }
      .btn:disabled {
        opacity: 0.4;
        cursor: default;
      }
      .btn.play {
        background: #7c9cff;
        color: #08111f;
        border-color: #7c9cff;
        margin-right: auto;
      }
    `,
  ],
})
export class AgentPipelineComponent implements OnDestroy {
  readonly steps = STEPS
  readonly idx = signal(0)
  readonly playing = signal(false)
  readonly step = computed(() => this.steps[this.idx()])

  private timer: ReturnType<typeof setInterval> | null = null

  phaseColor(phase: PipelineStep['phase']): string {
    return PHASE_COLORS[phase]
  }

  phaseLabel(phase: PipelineStep['phase']): string {
    return PHASE_LABELS[phase]
  }

  go(i: number) {
    this.stop()
    this.idx.set(i)
  }

  prev() {
    this.stop()
    this.idx.update((i) => Math.max(0, i - 1))
  }

  next() {
    this.stop()
    this.idx.update((i) => Math.min(this.steps.length - 1, i + 1))
  }

  togglePlay() {
    if (this.playing()) {
      this.stop()
      return
    }
    if (this.idx() === this.steps.length - 1) this.idx.set(0)
    this.playing.set(true)
    this.timer = setInterval(() => {
      if (this.idx() >= this.steps.length - 1) {
        this.stop()
        return
      }
      this.idx.update((i) => i + 1)
    }, 1800)
  }

  private stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.playing.set(false)
  }

  ngOnDestroy() {
    this.stop()
  }
}
