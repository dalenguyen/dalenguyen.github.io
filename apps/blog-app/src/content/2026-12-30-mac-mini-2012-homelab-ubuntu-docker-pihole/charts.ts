// Chart manifest for the Mac mini homelab post.
// Auto-discovered by mount-charts.ts via
// `import.meta.glob('/src/content/*/charts.ts')`.
import { ChartManifest } from '../../app/blog/charts/mount-charts'
import { DiskSizeComponent } from './disk-size.component'
import { DnsChoiceComponent } from './dns-choice.component'
import { DnsReachComponent } from './dns-reach.component'

const manifest: ChartManifest = {
  'disk-size': { component: DiskSizeComponent },
  'dns-choice': { component: DnsChoiceComponent },
  'dns-reach': { component: DnsReachComponent },
}

export default manifest
