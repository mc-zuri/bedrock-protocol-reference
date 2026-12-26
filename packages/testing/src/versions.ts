import { VERSIONS } from '@bedrock-reference/core'

/** All versions, or the one in the environment variable VERSION. */
export const versionsFor = (only: string | undefined): readonly string[] => VERSIONS.filter(version => !only || version === only)
export const versions = versionsFor(process.env['VERSION'])
