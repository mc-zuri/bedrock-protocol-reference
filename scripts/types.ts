// Makes packages/core/src/protocol/Bedrock.d.ts: the packets of every tested version as one set of types, from deps/minecraft-data.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { VERSIONS } from '../packages/core/src/versions.ts'

const root = resolve(import.meta.dirname, '..')
const data = join(root, 'deps/minecraft-data/data')

// 1.16.201 and 1.16.210 do not describe a map's data ("MapInfo: native"), and the generator stops at it: a copy calls it bytes
const copy = mkdtempSync(join(tmpdir(), 'bedrock-types-'))
try {
  mkdirSync(join(copy, 'bedrock'), { recursive: true })
  cpSync(join(data, 'dataPaths.json'), join(copy, 'dataPaths.json'))
  for (const folder of ['common', ...readdirSync(join(data, 'bedrock')).filter(name => VERSIONS.includes(name))]) {
    mkdirSync(join(copy, 'bedrock', folder))
    for (const file of folder === 'common' ? readdirSync(join(data, 'bedrock', folder)) : ['protocol.json', 'version.json']) cpSync(join(data, 'bedrock', folder, file), join(copy, 'bedrock', folder, file))
  }
  for (const version of VERSIONS) {
    const file = join(copy, 'bedrock', version, 'protocol.json')
    writeFileSync(file, readFileSync(file, 'utf8').replace(/"type":\s*"MapInfo"/g, '"type": "restBuffer"'))
  }
  execFileSync(process.execPath, [join(root, 'deps/types-minecraft-data/src/index.ts'), 'bedrock', ...VERSIONS, '--merge', '--name', 'Bedrock', '--data', copy, '--out', join(root, 'packages/core/src/protocol')], { cwd: root, stdio: 'inherit' })
} finally {
  rmSync(copy, { recursive: true, force: true })
}
