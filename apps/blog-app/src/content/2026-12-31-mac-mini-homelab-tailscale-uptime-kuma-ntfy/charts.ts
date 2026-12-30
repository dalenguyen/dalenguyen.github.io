// Chart manifest for the Mac mini homelab part 2 post.
// Auto-discovered by mount-charts.ts via
// `import.meta.glob('/src/content/*/charts.ts')`.
import { ChartManifest } from '../../app/blog/charts/mount-charts'
import { DnsRouteComponent } from './dns-route.component'
import { FailureAlertsComponent } from './failure-alerts.component'
import { SnatComponent } from './snat.component'

const manifest: ChartManifest = {
  'dns-route': { component: DnsRouteComponent },
  snat: { component: SnatComponent },
  'failure-alerts': { component: FailureAlertsComponent },
}

export default manifest
