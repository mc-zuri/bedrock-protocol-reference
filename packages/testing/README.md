# testing

| | |
| --- | --- |
| `versions`, `versionsFor` | All versions, or the one in the environment variable `VERSION`; `versionsFor` takes it as an argument |
| `recording`, `versionOf` | The packets in a recording of bedrock-observer, and its version |
| `cover` | The fewest packets that have every form |
| `FakeConnection`, `packet` | A server that says what the test wants |
| `installed`, `startServer` | Real servers, from the folder in `BEDROCK_SERVERS` |
| `toJson`, `fromJson` | JSON with bigints: `5n` is `"5n"`, and the text `5n` is `"\\5n"` |
| `toPrettyJson` | The same to read, with what fits into a line on one |

A real server runs where it is installed, in a world of its own that is deleted afterwards. Its `server.properties` is put back,
also after a run that was interrupted: at the next start.
