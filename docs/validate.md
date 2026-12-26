# Validate a change of minecraft-data

```sh
npm run validate                                                       # its master, and deps/minecraft-data
npm run validate -- PrismarineJS:master someone:their-branch           # two branches or commits on GitHub
npm run validate -- PrismarineJS:master ../minecraft-data 1.21.93      # a folder, and one version only
npm run validate -- PrismarineJS:master PrismarineJS#1372              # a pull request
npm run validate -- HEAD~1 HEAD                                        # two commits of deps/minecraft-data
```

It runs `packages/*/test/versions/*.test.ts` for every version against both, and prints what the second one fixes and breaks.
It ends with an error when something breaks. What the tests print is in `out/validate`. `deps/minecraft-data` stays as it is: a
hook ([`scripts/use-data.ts`](../scripts/use-data.ts)) makes the tests read the other files.

## What it proves

- **A packet reads as it did, and writes back to the same bytes.** The fixtures have each packet as `hex` and as `params`. This
  finds fields that are missing, too many, of the wrong length, or read as another value.
- **From the same state, the client makes the packet that the vanilla client sent,** and the server's packets change the state as
  they should. So the values also mean what they should: an id has to be the one that another packet had.
- `params` are what `deps/minecraft-data` has read when the recording was imported. A change that corrects a value, or gives a field
  another name, fails here too: look at the difference, and if it is right, import the recordings again with `--replace`.
- A name that a version does not have, such as a misspelled action, is written as 0 without an error. `writable.test.ts` reads back
  every packet that the client sends by itself, and compares the names.
- A field that has the same value in all recordings is not proven. A new form needs a new recording. For what no recording has,
  `bytes.test.ts` has the bytes worked out by hand: refused requests, the id of a bundle, the cost of a grindstone, a
  filtered name, material reducers, the tier of a trader.
- A test that ran before and does not run after counts as broken.

## Fix something

1. Find the packet that is wrong, and a test that shows it. If there is none, import a recording first. If no recording has it,
   add its bytes to `bytes.test.ts`, from a source other than minecraft-data.
2. Change `proto.yml` or `types.yml` in a checkout of minecraft-data. Its `npm run build` makes `protocol.json`.
3. `npm run validate -- PrismarineJS:master <checkout>`.
4. Check it out in `deps/minecraft-data`, then `npm run setup`, `npm run types`, `npm run docs` and `npm test`.
5. Run `npm run test:e2e` for the versions that changed: a server is the last word.
