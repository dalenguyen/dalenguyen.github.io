// Chart manifest for the Mac mini homelab part 3 post.
// Auto-discovered by mount-charts.ts via
// `import.meta.glob('/src/content/*/charts.ts')`.
import { ChartManifest } from '../../app/blog/charts/mount-charts'
import { BackupRunComponent } from './backup-run.component'
import { RetentionComponent } from './retention.component'

const manifest: ChartManifest = {
  'backup-run': { component: BackupRunComponent },
  retention: { component: RetentionComponent },
}

export default manifest
