import { Component, computed, signal, ViewEncapsulation } from '@angular/core'

type Owner = 'sdk' | 'you' | 'after'

interface Duty {
  owner: Owner
  label: string
  detail: string
  code?: string
}

const OWNERS: Record<Owner, { label: string; short: string; color: string }> = {
  sdk: { label: 'Claude Agent SDK handles', short: 'SDK', color: '#5ad19a' },
  you: { label: 'You bring', short: 'You', color: '#ff8a5c' },
  after: { label: 'After the run', short: 'After', color: '#c084fc' },
}

const OWNER_ORDER: Owner[] = ['sdk', 'you', 'after']

const DUTIES: Duty[] = [
  {
    owner: 'sdk',
    label: 'The agent loop',
    detail:
      'Call the model, read back its tool calls, run them, return the results, then repeat until the run is done. You describe the tools; the SDK runs the cycle so you never hand-roll it.',
    code: 'model → tool_use → execute → tool_result → model → …',
  },
  {
    owner: 'sdk',
    label: 'Tool-result plumbing',
    detail:
      "Each tool's output is serialized back into the message stream in the exact shape the model expects, matched to the call that produced it. You just return a value.",
    code: "return { content: [{ type: 'text', text: 'wrote ' + path }] }",
  },
  {
    owner: 'sdk',
    label: 'Context management',
    detail:
      "The SDK keeps the growing transcript inside the model's context window across a multi-turn run, so a long implementation doesn't overflow.",
  },
  {
    owner: 'you',
    label: 'The tools',
    detail:
      "A sandboxed workspace, git, and the GitHub API, exposed as MCP tools the model can call. The SDK can't know your environment — you decide what the agent is allowed to touch.",
    code: "createSdkMcpServer({\n  name: 'workspace',\n  tools: [write_file, read_file, run_tests],\n})",
  },
  {
    owner: 'you',
    label: 'The stop condition',
    detail:
      "When the run ends. Here it's the first result message, hard-capped by maxTurns so a confused agent can't loop forever.",
    code: 'for await (const msg of run) {\n  if (msg.type === "result") return msg\n}',
  },
  {
    owner: 'after',
    label: 'A fresh branch per run',
    detail:
      "When the run finishes, push to a throwaway branch scoped to this run and open the PR with the agent's summary as the body.",
    code: 'git push origin codemagpie/<runId>',
  },
  {
    owner: 'after',
    label: "Never the user's branch",
    detail:
      "The Implementer only ever pushes to its own branch. Review via PR is the boundary between an agent's output and your main line.",
  },
]

const LANES = OWNER_ORDER.map((owner) => ({
  owner,
  meta: OWNERS[owner],
  items: DUTIES.map((d, index) => ({ ...d, index })).filter((x) => x.owner === owner),
}))

@Component({
  selector: 'blog-agent-ownership',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="header">
        <span class="title">Who owns what in the run</span>
        <span class="hint">Click a duty</span>
      </div>

      <div class="body">
        <div class="lanes">
          @for (lane of lanes; track lane.owner) {
            <div class="lane" [class.focused]="cur().owner === lane.owner" [style.--c]="lane.meta.color">
              <div class="lane-head">
                <span class="lane-dot"></span>
                <span class="lane-label">{{ lane.meta.label }}</span>
              </div>
              <div class="lane-chips">
                @for (item of lane.items; track item.index) {
                  <button
                    class="chip"
                    [class.active]="item.index === sel()"
                    [attr.aria-pressed]="item.index === sel()"
                    (click)="sel.set(item.index)"
                  >
                    {{ item.label }}
                  </button>
                }
              </div>
            </div>
          }
        </div>

        <div class="panel">
          <div class="panel-header">
            <p class="panel-title">{{ cur().label }}</p>
            <span
              class="owner-badge"
              [style.background]="curMeta().color + '22'"
              [style.color]="curMeta().color"
            >
              {{ curMeta().short }}
            </span>
          </div>
          @if (cur().code) {
            <pre class="code">{{ cur().code }}</pre>
          }
          <p class="desc">{{ cur().detail }}</p>
        </div>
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
      .hint {
        font-size: 12px;
        color: #9aa7b5;
      }
      .body {
        display: grid;
        grid-template-columns: 230px 1fr;
        gap: 16px;
        align-items: start;
      }
      @media (max-width: 580px) {
        .body {
          grid-template-columns: 1fr;
        }
      }
      .lanes {
        display: grid;
        gap: 12px;
      }
      .lane {
        border: 1px solid #30363d;
        border-radius: 10px;
        padding: 10px;
        background: #0b0f16;
        transition: border-color 0.15s;
      }
      .lane.focused {
        border-color: var(--c, #7c9cff);
      }
      .lane-head {
        display: flex;
        align-items: center;
        gap: 7px;
        margin-bottom: 8px;
      }
      .lane-dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: var(--c, #7c9cff);
        flex-shrink: 0;
      }
      .lane-label {
        font-size: 12px;
        font-weight: 700;
        color: var(--c, #7c9cff);
        letter-spacing: 0.02em;
      }
      .lane-chips {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .chip {
        text-align: left;
        background: #161b22;
        border: 1px solid #30363d;
        border-radius: 8px;
        padding: 7px 10px;
        cursor: pointer;
        color: #9aa7b5;
        font: inherit;
        font-size: 12.5px;
        transition: all 0.15s;
      }
      .chip:hover {
        border-color: #4a5568;
        color: #cdd6e0;
      }
      .chip.active {
        border-color: var(--c, #7c9cff);
        color: #e6edf3;
        background: color-mix(in srgb, var(--c, #7c9cff) 14%, transparent);
        font-weight: 600;
      }
      .panel {
        border: 1px solid #30363d;
        border-radius: 10px;
        padding: 14px;
        background: #0b0f16;
      }
      .panel-header {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 10px;
        flex-wrap: wrap;
      }
      .panel-title {
        margin: 0;
        font-size: 15px;
        font-weight: 700;
        color: #e6edf3;
      }
      .owner-badge {
        font-size: 11px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 20px;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        white-space: nowrap;
      }
      .code {
        background: #161b22;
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
    `,
  ],
})
export class AgentOwnershipComponent {
  readonly lanes = LANES
  readonly sel = signal(0)
  readonly cur = computed(() => DUTIES[this.sel()])
  readonly curMeta = computed(() => OWNERS[this.cur().owner])
}
