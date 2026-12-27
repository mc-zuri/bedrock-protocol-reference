import { VERSIONS, type BedrockVersion } from '../../src/protocol/versions.ts'

/** All versions, or the one in the environment variable VERSION. */
export const versionsFor = (only: string | undefined): readonly BedrockVersion[] => VERSIONS.filter(version => !only || version === only)
export const versions = versionsFor(process.env['VERSION'])
