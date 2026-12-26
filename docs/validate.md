# Validate a change of minecraft-data

```sh
npm run validate                                                       # its master, and deps/minecraft-data
npm run validate -- PrismarineJS:master someone:their-branch           # two branches or commits on GitHub
npm run validate -- PrismarineJS:master ../minecraft-data 1.21.93      # a folder, and one version only
```

It runs `packages/*/test/versions/*.test.ts` for every version against both, and prints what the second one fixes and breaks.
It ends with an error when something breaks. What the tests print is in `out/validate`. `deps/minecraft-data` stays as it is: a
hook ([`scripts/use-data.ts`](../scripts/use-data.ts)) makes the tests read the other files.

## What it proves

- **A packet reads and writes back to the same bytes.** This finds fields that are missing, too many, or of the wrong length.
  It does not find a field that is read with another meaning of the same length: a zigzag number that is read as an unsigned one
  still writes back the same.
- **From the same state, the client makes the packet that the vanilla client sent.** This finds those too, as an id has to be the
  one that another packet had.
- A field that has the same value in all recordings is not proven. A new form needs a new recording.

## Fix something

1. Find the packet that is wrong, and a test that shows it. If there is none, add a recording first.
2. Change `proto.yml` or `types.yml` in a checkout of minecraft-data. Its `npm run build` makes `protocol.json`.
3. `npm run validate -- PrismarineJS:master <checkout>`.
4. Check it out in `deps/minecraft-data`, then `npm run setup`, `npm run types`, `npm run docs` and `npm test`.
5. Run `npm run test:e2e` for the versions that changed: a server is the last word.
