import { Component, computed, signal, ViewEncapsulation } from '@angular/core'

const TOTAL_GB = 108
const DEFAULT_GB = 54

@Component({
  selector: 'blog-disk-size',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="header">
        <span class="title">ubuntu-vg: {{ total }} GB</span>
        <span class="subtitle">installer storage summary</span>
      </div>

      <div class="track">
        <div class="used" [style.width.%]="usedPct()">
          <span>ubuntu-lv {{ size() }} GB</span>
        </div>
        @if (free() > 0) {
          <div class="free"><span>unused {{ free() }} GB</span></div>
        }
      </div>

      <div class="row">
        <button type="button" [class.active]="!fixed()" (click)="fixed.set(false)">Installer default</button>
        <button type="button" [class.active]="fixed()" (click)="fixed.set(true)">Edit → size to max</button>
      </div>

      @if (fixed()) {
        <p class="note"><b>All {{ total }} GB</b> is now usable by Ubuntu, Docker images and Pi-hole data.</p>
      } @else {
        <p class="note">
          <b>Half the disk is unused.</b> Ubuntu only sees {{ size() }} GB. Docker images fill that fast.
        </p>
      }

      <div class="fix">
        <span class="muted">Already installed? Grow it in place:</span>
        <code>sudo lvextend -r -l +100%FREE /dev/ubuntu-vg/ubuntu-lv</code>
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
      .subtitle, .muted { color: #9aa7b5; font-size: 13px; }
      .track { display: flex; height: 40px; background: #0b0f16; border: 1px solid #30363d;
        border-radius: 8px; overflow: hidden; font-size: 13px; font-weight: 600; }
      .used { background: #7c9cff; color: #0b0f16; display: flex; align-items: center;
        padding: 0 10px; white-space: nowrap; transition: width 0.3s ease; }
      .free { flex: 1; display: flex; align-items: center; justify-content: center;
        color: #ff8a5c; white-space: nowrap;
        background: repeating-linear-gradient(45deg, #0b0f16 0 8px, #1c1410 8px 16px); }
      .row { display: flex; gap: 8px; flex-wrap: wrap; }
      button { font: inherit; font-size: 13px; color: #9aa7b5; background: #0b0f16;
        border: 1px solid #30363d; border-radius: 8px; padding: 6px 12px; cursor: pointer; }
      button.active { color: #e6edf3; border-color: #7c9cff; background: #1b2235; }
      .note { margin: 0; color: #9aa7b5; font-size: 14px; }
      .note b { color: #e6edf3; }
      .fix { display: grid; gap: 4px; }
      code { font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: #5ad19a;
        background: #0b0f16; border: 1px solid #30363d; border-radius: 6px; padding: 6px 10px;
        overflow-x: auto; white-space: nowrap; }
    `,
  ],
})
export class DiskSizeComponent {
  readonly total = TOTAL_GB
  readonly fixed = signal(false)
  readonly size = computed(() => (this.fixed() ? TOTAL_GB : DEFAULT_GB))
  readonly free = computed(() => TOTAL_GB - this.size())
  readonly usedPct = computed(() => (this.size() / TOTAL_GB) * 100)
}
