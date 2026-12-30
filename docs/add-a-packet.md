# Add a packet or a topic

A topic is something that the client can do, such as chunks, movement or login. It has no folder of its own in `src`: each part
goes to the others of its kind.

| | |
| --- | --- |
| `src/state/<topic>.ts` | What is known, as plain data; a field of `ClientState` in `state.ts` |
| `src/state/handlers/<packet>.ts` | Takes a packet of the server into the state. Add it to `index.ts`. A packet has one handler, also when two topics need it |
| `src/protocol/codecs/<packet>.ts` | Makes a packet to send from the state |
| `src/client/systems/<name>.ts` | What the client sends by itself, in each tick |
| `src/client/<topic>.ts` | What a user of the client can ask or do: a field of `Client` |
| `test/versions/<topic>.*.test.ts` | Runs for every version, and by `npm run validate` |
| `test/fixtures/<topic>/`, `scripts/<topic>/` | Recorded packets, and the script that imports them |
| `test/e2e/<topic>.test.ts` | Real servers |
| `docs/<topic>/` | `how-it-works.md`, written by hand: the order of the packets, and why. `config.ts`: which packets `npm run docs` makes `versions.md` of |

## Rules

- Handlers and codecs are functions of the state. They send nothing, wait for nothing, and look at no clock.
- Time is in ticks, from a `Clock`: `RealClock` ticks every 50 ms, a test uses `ManualClock`.
- What differs between versions is read from the schema where it shows there, and named in one place. Only what does not
  show in the schema compares the protocol number.
- A packet of the server with a handler has real samples in `test/fixtures/handled`: they are read, written back, and given to the handler.
  `npm run import:handled -- <recordings> 1.26.70` makes them, without names of players.
- The replay of all recordings and the tests on real servers are slow: they run before a release, or when much has changed. What they find gets a unit test.
- Each file with code has its own unit test beside it, and `npm run coverage` stays at 100% of lines, branches and functions. Code that no test can
  reach is taken out. Only the code that starts real servers is left out of it.
- A test of `test/versions` takes its versions from `test/support/versions.ts`, and has data for each in a file of its own.
- Fixtures come from recordings of bedrock-observer, by a script. A case has the state, the action, every packet as `params` and
  `hex`, and the state after it. `cover` keeps the fewest that have every form. They must not have names of players, worlds or
  Realms.
- A packet that is no answer to the client, such as the lists when it joins, is a case by itself (`alone`), cut to one entry of each form.
- What no recording has gets a test with its bytes worked out by hand, as in `inventory.bytes.test.ts`. Writing and reading with the same wrong type
  proves nothing.
- What the client sends by itself is written and read back on every version, with all its names, as in `inventory.writable.test.ts`.
- What the documentation says about vanilla is seen in a recording. If it is not, the text says so.
