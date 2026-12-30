import { SeasonTheme } from '../../season-decor.component'
import { SpringEffectsComponent } from './effects.component'

/**
 * Spring's entry point. Discovered automatically by the glob in
 * season-decor.component.ts — this file is never imported by name.
 */
const theme: SeasonTheme = {
  effects: SpringEffectsComponent,
}

export default theme
