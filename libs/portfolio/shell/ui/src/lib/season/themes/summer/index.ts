import { SeasonTheme } from '../../season-decor.component'
import { SummerEffectsComponent } from './effects.component'

/**
 * Summer's entry point. Discovered automatically by the glob in
 * season-decor.component.ts — this file is never imported by name.
 */
const theme: SeasonTheme = {
  effects: SummerEffectsComponent,
}

export default theme
