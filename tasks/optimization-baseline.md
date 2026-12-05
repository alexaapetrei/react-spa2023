# Question-set optimization baseline

Base revision: `9704c98` on `drawer-trigger`.

Fixture: `bench/export-fixture.ts`, run with `vp run bench:export`.
Output: `/tmp/opencode/baseline.zip`.

| Metric | Value |
|---|---:|
| ZIP bytes | 7,776,211 |
| Entries | 556 |
| `set.json` uncompressed | 7,921,608 |
| `set.json` compressed | 1,447,304 |
| Image entries | 555 |
| Image uncompressed bytes | 6,252,887 |
| Unique image payloads | 537 |
| Duplicate image entries | 18 |
| Duplicate compressed bytes | 177,472 |
| Export time | ~800 ms |

The fixture has one custom category, one custom question with the same image on the question and answer A, and one built-in edit. The custom image reuses a built-in image, so duplicate groups span custom and built-in references.

Baseline gate:

- `vp run check`: exit 0
- `vp test`: 57 files, 454 tests, exit 0
- `vp build`: exit 0

Ownership for the wave:

| Worktree | Branch | Owner | Files |
|---|---|---|---|
| `react-spa2023-opt-a1` | `opt-a1` | Agent 1 | `bench/` JSON benchmarks only |
| `react-spa2023-opt-a2` | `opt-a2` | Agent 2 | `bench/` ZIP benchmarks and focused tests |
| `react-spa2023-opt-a3` | `opt-a3` | Agent 3 | image registry in `src/lib/db/zip.ts` and new module/tests |
| `react-spa2023-opt-a4` | `opt-a4` | Agent 4 | model proposal, isolated adapters/tests |
| `react-spa2023-opt-a5` | `opt-a5` | Agent 5 | acceptance tests/fixtures |

Production integration is owned by Luna. Agents 1, 2, 4 and 5 must not change production code. Agent 3 owns the dedupe path; Agent 2's compression changes are integrated only after Agent 3's changes.
