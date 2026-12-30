import { VERSIONS, type BedrockVersion } from '../../src/protocol/versions.ts'

/** All versions, or those in the environment variable VERSION, with commas between them. */
export const versionsFor = (only: string | undefined): readonly BedrockVersion[] => VERSIONS.filter(version => !only || only.split(',').includes(version))
export const versions = versionsFor(process.env['VERSION'])
