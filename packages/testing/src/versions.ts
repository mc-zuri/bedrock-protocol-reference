import { VERSIONS } from '@bedrock-reference/core'

/** All versions, or the one in the environment variable VERSION. */
export const versions: readonly string[] = VERSIONS.filter(version => !process.env['VERSION'] || version === process.env['VERSION'])
