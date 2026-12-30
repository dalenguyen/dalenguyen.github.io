// Chart manifest for the model-agnostic GitHub coding agent post.
// Auto-discovered by mount-charts.ts via
// `import.meta.glob('/src/content/*/charts.ts')`.
import { ChartManifest } from '../../app/blog/charts/mount-charts'
import { AgentPipelineComponent } from './agent-pipeline.component'
import { AgentOwnershipComponent } from './agent-ownership.component'

const manifest: ChartManifest = {
  'agent-pipeline': { component: AgentPipelineComponent },
  'agent-ownership': { component: AgentOwnershipComponent },
}

export default manifest
