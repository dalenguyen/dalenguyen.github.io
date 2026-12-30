# Component templates

Copy-paste skeletons for interactive blog widgets. Adapt names and contents; keep the
ShadowDom encapsulation and the dark "figure card" palette. Place every file in the post's
co-located folder: `apps/blog-app/src/content/<slug>/`.

Relative import paths below assume that folder depth (`../../app/blog/...`).

## 1. Placeholder (in the `.md`)

```html
<div data-chart="my-key">Short fallback caption for no-JS readers. Enable JavaScript to view.</div>
```

The `data-chart` value is the key looked up in `charts.ts`. Use as many as needed per post.

## 2. Manifest — `charts.ts`

```ts
// Auto-discovered by mount-charts.ts via import.meta.glob('/src/content/*/charts.ts').
import { BarChartComponent } from '../../app/blog/charts/bar-chart.component'
import { ChartManifest } from '../../app/blog/charts/mount-charts'
import { myBarsConfig } from './my-bars.data'
import { MyWidgetComponent } from './my-widget.component'

const manifest: ChartManifest = {
  'my-bars': { component: BarChartComponent, inputs: { config: myBarsConfig } },
  'my-key': { component: MyWidgetComponent },
}

export default manifest
```

## 3. Bar chart data — `*.data.ts` (reusing the shared BarChartComponent)

`BarChartConfig` / `BarMetric` live in `src/app/blog/charts/chart.types.ts`. Each metric is
either `series` (grouped) OR `single` + `colors`. With more than one metric, a toggle appears.

```ts
import { BarChartConfig } from '../../app/blog/charts/chart.types'

// Single-series (simplest):
export const myBarsConfig: BarChartConfig = {
  labels: ['Analog', 'Next.js', 'SvelteKit'],
  legend: [{ name: 'Median render (ms)', color: '#7c9cff' }],
  metrics: [
    {
      key: 'render',
      buttonLabel: 'Median render (ms)',
      single: [12, 24, 18],
      colors: ['#7c9cff', '#ff8a5c', '#5ad19a'],
      note: 'Illustrative median render time (ms) — lower is faster. <b>Hover a bar.</b>',
      valLabel: (v) => String(v),
      yLabel: (v) => String(v),
      tip: (v) => v + ' ms',
    },
  ],
}

// Grouped series (two bars per label) — replace the metric above with:
//   series: [
//     { name: 'MLX', color: '#7c9cff', vals: [80, 77, 70] },
//     { name: 'Ollama', color: '#ff8a5c', vals: [52, 52, 48] },
//   ],
// and omit single/colors. Add a second metric object to get a toggle.
```

## 4. Bespoke component skeleton — `my-widget.component.ts`

Standalone, ShadowDom, signal-based. Self-styled with the dark palette. Clean up any timers
in `ngOnDestroy`.

```ts
import { Component, computed, signal, ViewEncapsulation } from '@angular/core'

@Component({
  selector: 'blog-my-widget',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="header">
        <span class="title">Widget title</span>
        <span class="subtitle">context</span>
      </div>

      <div class="row">
        <span class="muted">Input</span>
        <input type="range" min="0" max="100" [value]="value()"
               (input)="value.set(+$any($event.target).value)" />
        <span class="readout">{{ value() }}</span>
      </div>

      <div class="bar-track"><div class="bar-fill" [style.width.%]="value()"></div></div>
      <p class="note">Derived output: <b>{{ derived() }}</b></p>
    </div>
  `,
  styles: [
    `
      :host { display: block; text-align: left; color: #e6edf3;
        font: 16px/1.6 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
      .card { background: #161b22; border: 1px solid #30363d; border-radius: 14px;
        padding: 20px; margin: 22px 0; display: grid; gap: 16px; }
      .header { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
      .title { font-size: 15px; font-weight: 700; }
      .subtitle, .muted { color: #9aa7b5; font-size: 13px; }
      .row { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
      input[type='range'] { flex: 1; min-width: 200px; accent-color: #7c9cff; height: 5px; }
      .readout { font-weight: 700; font-variant-numeric: tabular-nums; color: #7c9cff; }
      .bar-track { background: #0b0f16; border: 1px solid #30363d; border-radius: 8px;
        height: 24px; overflow: hidden; }
      .bar-fill { height: 100%; border-radius: 7px; background: #7c9cff;
        transition: width 0.18s ease; min-width: 3px; }
      .note { margin: 0; color: #9aa7b5; font-size: 13px; }
      .note b { color: #e6edf3; }
    `,
  ],
})
export class MyWidgetComponent {
  readonly value = signal(40)
  readonly derived = computed(() => this.value() * 2)
}
```

### If the component uses a timer or listener

```ts
import { Component, OnDestroy, signal, ViewEncapsulation } from '@angular/core'

export class MyWidgetComponent implements OnDestroy {
  private timer: ReturnType<typeof setInterval> | null = null
  // ... start with setInterval(...) on some action ...
  private stop() { if (this.timer) clearInterval(this.timer); this.timer = null }
  ngOnDestroy() { this.stop() }
}
```

## 5. Stepper / multi-chip row (must fit the ~660px content column)

A horizontal row of N numbered "steps" (or tabs/chips) is a common widget — but at the blog's
~660px content width it wraps two ugly ways unless authored carefully:

- **Labels break mid-phrase** ("Activity 1" → two lines) when chips are forced to equal width
  with `flex: 1 1 0` — flex-basis `0` sizes chips by grow factor alone and ignores the label.
- **A lone chip drops to a second row, full-width**, when the chips' natural total just exceeds
  the column and each chip is allowed to grow into the empty row.

Size chips to their content, keep every label on one line, and keep the per-chip footprint small
so all N fit one row at ~660px (it still wraps as whole chips on true mobile):

```css
.stepper { display: flex; flex-wrap: wrap; gap: 4px; }  /* wraps whole chips on mobile */
.seg {
  flex: 1 1 auto;          /* size to content, then share leftover width — NOT `1 1 0` */
  min-width: 0;
  display: flex; align-items: center; gap: 6px;
  padding: 6px 8px;        /* compact — 7 short-label chips must fit ~660px */
  font-size: 11.5px;
  /* + card border / bg / radius from the palette */
}
.seg-label { white-space: nowrap; }   /* never break a label mid-phrase */
.seg .dot { width: 18px; height: 18px; }  /* small number badge */
```

Reference: `apps/blog-app/src/content/2026-07-20-getting-started-with-temporal/durable-flow.component.ts`
(the 7-step "Surviving a worker crash" stepper). Rule of thumb: at ~660px, ~7 chips with short
labels is the ceiling for one row. Beyond that, drop the number badges, shorten labels, or make
the row scroll instead of wrap (`flex-wrap: nowrap; overflow-x: auto` with `flex: 1 0 auto` chips).
Always confirm in the browser at the real content width, not a wide viewport (see SKILL.md → Verify).

## 6. 3D scene with three.js

Use this for any subject where depth or movement helps: a network, a molecule, a stack of
layers, a machine part, a city. Build the objects the article talks about. Split it in two files. The component stays small and SSR-safe. The scene module holds all
three.js code and loads only in the browser, so three.js becomes its own lazy chunk.

**Widget component** - render the 2D widget as usual, and add a stage that is hidden until
the scene is ready:

```ts
import { afterNextRender, Component, DestroyRef, ElementRef, inject, signal, viewChild, ViewEncapsulation } from '@angular/core'
import type { MyScene } from './my-scene'   // type-only: erased at build time

@Component({
  selector: 'blog-my-3d',
  standalone: true,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="card">
      <div class="stage" #stage [hidden]="!has3d()"><!-- controls go here --></div>
      <!-- 2D version of the widget: the fallback when WebGL fails -->
    </div>
  `,
  styles: [`
    .stage { position: relative; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden; }
    .stage canvas { display: block; width: 100%; height: 100%; }
    @media (max-width: 520px) { .stage { aspect-ratio: 4 / 3; } }
  `],
})
export class My3dComponent {
  readonly has3d = signal(false)
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage')
  private scene?: MyScene
  private destroyed = false

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.destroyed = true; this.scene?.dispose() })
    afterNextRender(async () => {
      try {
        const { createMyScene } = await import('./my-scene')
        if (this.destroyed) return
        this.has3d.set(true)                       // show the stage so it has a size
        const scene = await createMyScene(this.stage().nativeElement)
        if (this.destroyed) scene.dispose(); else this.scene = scene
      } catch {
        this.has3d.set(false)                      // no WebGL: keep the 2D widget
      }
    })
  }
}
```

**Scene module** (`my-scene.ts`) - checklist:

1. `const THREE = await import('three')`, and addons from `three/addons/...`
   (for example `three/addons/lines/LineSegments2.js`). Never a static value import.
2. For types, use `import type { Vector3, BufferGeometry, ... } from 'three'`. Do NOT use
   `InstanceType<typeof THREE.X>`: it gives generic types that fail the Vite type check
   (the dev server answers the module with HTTP 500, the catch runs, and the stage stays hidden).
3. Track every geometry, material and texture in an array, and dispose them all in `dispose()`,
   plus `renderer.dispose()`, `cancelAnimationFrame`, observer `disconnect()`, and canvas removal.
4. Render only when something changed. Use a `ResizeObserver` on the stage to refit the camera,
   and an `IntersectionObserver` to stop rendering while the widget is off screen.
5. Respect `prefers-reduced-motion`: skip the travel animation and show the end state.
6. Give the canvas `role="img"` and an `aria-label`. Cap `setPixelRatio` at 2.

Check: after `npx nx build blog-app`, `.vercel/output/static/assets/` must have separate
`three.module-*.js` and `my-scene-*.js` chunks, and `index.html` must not contain three.js code.

Reference: `apps/blog-app/src/content/2026-12-29-mac-mini-2012-homelab-ubuntu-docker-pihole/`
(`dns-scene.ts`, `dns-reach.component.ts`).

## Palette reference

| Token | Value | Use |
|---|---|---|
| Card bg | `#161b22` | widget background |
| Darker bg | `#0b0f16` | tracks, code, toggles |
| Border | `#30363d` | all borders |
| Accent | `#7c9cff` | primary highlight / slider |
| Text | `#e6edf3` | primary text |
| Muted | `#9aa7b5` | secondary text, captions |
| Series alt | `#ff8a5c`, `#5ad19a`, `#ffd166`, `#ef6f8c` | extra bar/series colors |
