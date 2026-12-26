# Add a package

A package is one topic, such as chunks, movement or login. [`inventory`](../packages/inventory) is the example to follow.

```
packages/<name>/
  package.json          "@bedrock-reference/<name>"; it depends on core, and for its tests on testing
  README.md             what it does, and how to use it
  src/
    state.ts            what is known, as plain data
    handlers/           a file for each packet of the server: (packet, state, context) => void
    packets/            a file for each packet to send, made from the state
    *.test.ts           the unit test of a file is beside it: client.ts, client.test.ts
  test/                 what is not about one file, and helpers
    versions/           run for every version, and by `npm run validate`
    e2e/                real servers
  docs/
    how-it-works.md     written by hand: the order of the packets, and why
    config.ts           which packets `npm run docs` makes docs/versions.md of
```

## Rules

- Handlers and builders are functions of the state. They send nothing, wait for nothing, and look at no clock.
- Time is in ticks, from a `Clock`: `RealClock` ticks every 50 ms, a test uses `ManualClock`.
- What differs between versions is read from the schema where it shows there, and named in one place. Only what does not
  show in the schema compares the protocol number.
- Each file with code has its own unit test, and `npm run coverage` stays at 100% of lines, branches and functions. Code that no test can
  reach is taken out. Only the code that starts real servers is left out of it.
- A test of `test/versions` takes its versions from `versions` of `@bedrock-reference/testing`, and has data for each in a file of
  its own.
- Fixtures come from recordings of bedrock-observer, by a script. A case has the state, the action, every packet as `params` and
  `hex`, and the state after it. `cover` keeps the fewest that have every form. They must not have names of players, worlds or
  Realms.
- A packet that is no answer to the client, such as the lists when it joins, is a case by itself (`alone`), cut to one entry of each form.
- What no recording has gets a test with its bytes worked out by hand, as in `bytes.test.ts`. Writing and reading with the same wrong type
  proves nothing.
- What the client sends by itself is written and read back on every version, with all its names, as in `writable.test.ts`.
- What the documentation says about vanilla is seen in a recording. If it is not, the text says so.
