// Schema-level invariants checked on every version of minecraft-data (runs under npm test and npm run validate).
import assert from 'node:assert/strict'
import { suite, test } from 'node:test'
import { AREA_OF, SCREEN_AREA } from '../../src/protocol/containers.ts'
import { enumOf, isObject, schemaOf, type Json } from '../../src/protocol/schema.ts'
import { versionInfo } from '../../src/protocol/version-info.ts'
import { versions } from '../support/versions.ts'

const PRIMITIVES = new Set([
  'void', 'bool', 'i8', 'u8', 'i16', 'u16', 'li16', 'lu16', 'i32', 'u32', 'li32', 'lu32', 'i64', 'u64', 'li64', 'lu64',
  'f32', 'lf32', 'f64', 'lf64', 'varint', 'varint64', 'varint128', 'zigzag32', 'zigzag64', 'string', 'pstring', 'buffer',
  'restBuffer', 'cstring', 'uuid', 'bitfield', 'container', 'array', 'count', 'switch', 'option', 'mapper', 'bitflags',
  'encapsulated', 'topBitSetTerminatedArray', 'byterot', 'nbt', 'lnbt', 'littleVarintNBT', 'nbtLoop', 'varlong', 'native'
])

/** Collects every named type referenced inside a protodef schema node. */
function referencedTypes (node: Json | undefined, out: Set<string>): void {
  if (typeof node === 'string') { out.add(node); return }
  if (!Array.isArray(node)) return
  const [kind, options] = node
  if (kind === 'container' && Array.isArray(options)) {
    for (const field of options) if (isObject(field)) referencedTypes(field['type'], out)
  } else if (kind === 'array' && isObject(options)) {
    referencedTypes(options['countType'], out)
    referencedTypes(options['type'], out)
  } else if (kind === 'option') {
    referencedTypes(options, out)
  } else if (kind === 'switch' && isObject(options)) {
    if (isObject(options['fields'])) for (const branch of Object.values(options['fields'])) referencedTypes(branch, out)
    referencedTypes(options['default'], out)
  } else if (kind === 'mapper' && isObject(options)) {
    referencedTypes(options['type'], out)
  } else if (kind === 'bitflags' && isObject(options)) {
    referencedTypes(options['type'], out)
  } else if (kind === 'encapsulated' && isObject(options)) {
    referencedTypes(options['lengthType'], out)
    referencedTypes(options['type'], out)
  }
}

for (const version of versions) {
  suite(version, () => {
    const { protocol, types } = schemaOf(version)

    test('every packet type reference resolves to a known primitive or schema type', () => {
      const refs = new Set<string>()
      for (const [name, def] of Object.entries(types)) {
        if (name.startsWith('packet_')) referencedTypes(def, refs)
      }
      const missing = [...refs].filter(name => !PRIMITIVES.has(name) && types[name] === undefined)
      assert.deepEqual(missing, [], `unresolved types in ${version}`)
    })

    test('every container slot type and window type is mapped in containers.ts', () => {
      if (types['ContainerSlotType']) {
        const unmapped = Object.values(enumOf(types['ContainerSlotType'])).filter(name => !(name in AREA_OF))
        assert.deepEqual(unmapped, [], `unmapped ContainerSlotType in ${version}`)
      }
      if (types['WindowType']) {
        const unmapped = Object.values(enumOf(types['WindowType'])).filter(name => !(name in SCREEN_AREA))
        assert.deepEqual(unmapped, [], `unmapped WindowType in ${version}`)
      }
    })

    test('versionInfo derives valid protocol capabilities', () => {
      const info = versionInfo(version)
      assert.equal(info.protocol, protocol)
      assert.ok(info.actions.size > 0)
      assert.ok(info.inputFlags.size > 0)
    })
  })
}
