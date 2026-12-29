// Gets what the demo needs: its packages, and bedrock-viewer at the commit that it is made for. That one is not a part of this repository.
//   npm run demo:setup            BEDROCK_VIEWER=<folder> for a checkout that is there already
import { execSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { viewerProblem } from '../server/viewer.ts'

const REPOSITORY = 'https://github.com/mc-zuri/bedrock-viewer', COMMIT = 'b4110e4875c38cf2616d775654491ee409189e9a'
const demo = join(import.meta.dirname, '..'), checkout = join(demo, '.viewer')

function run (command: string, cwd: string, env: Record<string, string> = {}): void {
  console.log(`> ${command}`)
  execSync(command, { cwd, stdio: 'inherit', env: { ...process.env, ...env } })
}

run('npm install --no-audit --no-fund', demo)
if (viewerProblem() && !process.env['BEDROCK_VIEWER']) {
  if (!existsSync(join(checkout, '.git'))) run(`git clone --filter=blob:none ${REPOSITORY} .viewer`, demo)
  run(`git fetch origin ${COMMIT}`, checkout)
  run(`git checkout ${COMMIT}`, checkout)
  run('git submodule update --init --recursive --depth 1', checkout)
  // the version of pnpm that its package.json names; the scripts run after it, in their order
  const pnpm = 'npx --yes pnpm@11.13.0'
  run(`${pnpm} install --frozen-lockfile --ignore-scripts --filter prismarine-viewer...`, checkout, { PUPPETEER_SKIP_DOWNLOAD: '1' })
  run(`${pnpm} --recursive rebuild canvas`, checkout)
  run(`${pnpm} --filter minecraft-data run generate:data`, checkout)
  // the pictures and shapes of the blocks and entities, for all versions of Bedrock
  run(`${pnpm} --filter prismarine-viewer run prepare`, checkout, { PRISMARINE_VIEWER_VERSIONS: 'bedrock' })
}
const problem = viewerProblem()
if (problem) throw new Error(problem)
console.log('Done: npm run demo')
