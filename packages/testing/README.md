# testing

| | |
| --- | --- |
| `versions` | All versions, or the one in the environment variable `VERSION` |
| `recording` | The packets in a recording of bedrock-observer |
| `cover` | The fewest packets that have every form |
| `FakeConnection`, `packet` | A server that says what the test wants |
| `installed`, `startServer` | Real servers, from the folder in `BEDROCK_SERVERS` |
| `toJson`, `fromJson` | JSON with bigints: `5n` is `"5n"` |

A real server runs where it is installed, in a world of its own that is deleted afterwards. Its `server.properties` is put back,
also after a run that was interrupted: at the next start.
