# Question-set optimization report

Base revision: `6f86b11` on `drawer-trigger` (agents branched from `9704c98`).
Fixture: `bench/export-fixture.ts`, `vp run bench:export` (same input for every number).
Baseline archive: `/tmp/opencode/baseline-v3.zip`.
Optimized archive: `/tmp/opencode/optimized-v3.zip` (same byte size on regeneration; ZIP timestamps change the hash).

## Decision

Integrated three lossless changes:

1. One global image registry for the whole archive: identical image bytes become one entry, referenced by short deterministic paths (`images/1.jpg`).
2. DEFLATE level 6 for image entries (was level 0), because it saves 327,399 bytes on the deduplicated image set.
3. `set.json` keeps DEFLATE level 6 and pretty formatting.

Not integrated:

- Compact JSON (`JSON.stringify` without indentation): measured 162,912 bytes smaller, but it removes the hand-editable shape promised by `docs/specs/import-export.md`. Available as a follow-up if size wins over editability.
- Short property names / answer arrays: only 31,622 bytes better than compact JSON, at a large readability cost.
- DEFLATE level 9: 2,932 bytes better than level 6 for about 250 ms more per export. Not worth it.
- Unified v4 model: a measured 64,272 bytes better than a compact v3 archive, but it needs a new file format and an import path. Not approved.

## Measurements

| Variant | ZIP bytes | Compressed JSON bytes | Image payload bytes | Unique images | Export ms (single run) | Import (parse) ms, median of 5 |
|---|---:|---:|---:|---:|---:|---:|
| Baseline v3 | 7,776,211 | 1,447,304 | 6,252,887 | 537 | ~800 | 258 |
| Optimized v3 | 7,250,482 | 1,446,720 | 6,075,415 | 537 | ~1,000 | 298 |
| Unified model prototype | not produced as an archive | 1,220,231 (answer-first, compact) | unchanged | 537 | not measured | not measured |

Reduction: `100 × (7,776,211 − 7,250,482) / 7,776,211 = 6.76%` (−525,729 bytes).

The baseline has 555 image entries but 537 unique payloads: 18 duplicate entries, 177,472 duplicate bytes. The optimized archive has 537 entries, no duplicates.

### Attribution (sequential, no overlap)

| Step | Bytes |
|---|---:|
| Image deduplication (177,472 payload + 18 entry records) | 179,930 |
| DEFLATE level 6 on the 537 remaining images | 327,399 |
| Short asset paths (584 compressed JSON + ~17,816 ZIP name metadata) | 18,400 |
| Total | 525,729 |

Measured by rebuilding the baseline archive one change at a time with fflate and comparing archive bytes. The steps are sequential, so they sum exactly to the production total: 7,776,211 − 179,930 − 327,399 − 18,400 = 7,250,482.

Compact JSON would add 162,912 bytes of savings (total 688,641, 8.85%). It is an option, not an integrated change.

## Agent results

```text
Agent: 1
Status: PASS
Base revision: 9704c98
Files changed: bench/json-structure.ts, bench/question-set-compact.ts, bench/question-set-compact.test.ts, package.json (bench:json)
Changes: benchmark only; no production codec change.
Tests and actual results: semantic-equivalence checks exact for short-key variants; compact and canonical order are byte-identical JSON.
Measurements: pretty 7,921,608 B JSON / 1,447,304 B deflate-6 / 7,776,211 B ZIP; compact 4,603,695 / 1,284,503 / 7,613,410; short keys 4,142,776 / 1,252,881 / 7,581,788; keyed answer arrays 4,298,965 / 1,265,258 / 7,594,165. DEFLATE 9 saves 2,932 B over 6 on pretty JSON.
Compatibility impact: none; all variants reverse to the same document.
Unresolved issues: compact JSON trades away pretty-printed editability.
Handoff interface: vp run bench:json in /home/alapet/worktrees/react-spa2023-opt-a1.
```

```text
Agent: 2
Status: PASS
Base revision: 9704c98
Files changed: bench/zip-benchmark.ts, bench/fixture.ts, bench/measure.ts, package.json (bench:zip)
Changes: compression settings measured; level 6 integrated by Luna.
Tests and actual results: every variant round-trips byte-identical.
Measurements: JSON level 0 7,921,722 B; level 1 1,743,429 B; level 6 1,447,418 B; level 9 1,444,486 B ZIP bytes. Images at level 6 save 344,776 B on the baseline archive; level 9 adds only 2,932 B for ~250 ms. Export at level 6 ~614 ms vs ~415 ms at level 0 in the benchmark harness.
Compatibility impact: standard ZIP, same entries, async fflate API unchanged.
Unresolved issues: fflate's termination callback did not fire in the benchmark; the production path does not use cancellation, so no behavior changed.
Handoff interface: vp run bench:zip in /home/alapet/worktrees/react-spa2023-opt-a2.
```

```text
Agent: 3
Status: PASS
Base revision: 9704c98
Files changed: src/lib/db/zip.ts, src/lib/db/media.ts, src/lib/db/zip.test.ts
Changes: one image registry keyed by SHA-256 plus byte equality; short names; one read per Blob; concurrent-safe registration.
Tests and actual results: 51 zip tests pass, including shared bytes across question/answer/built-in, distinct bytes kept apart, one read per Blob, round-trip byte equality, and v3 import of shared paths.
Measurements: 555 references, 537 unique payloads, 18 duplicate entries, 177,472 duplicate bytes removed; image payload 6,252,887 -> 6,075,415 B.
Compatibility impact: old slot-based names and manual paths still parse; v1/v2/v3 import unchanged.
Unresolved issues: identical bytes registered with different MIME types collapse to the first extension (bytes are identical, so no image content is lost).
Handoff interface: src/lib/db/zip.ts image registry, src/lib/db/media.ts hashContentBytes.
```

```text
Agent: 4
Status: PASS (proposal only, not approved)
Base revision: 9704c98
Files changed: bench/model-audit.ts, bench/unified-model.ts, bench/unified-model.test.ts, package.json (bench:model)
Changes: unified question/answer contract evaluated; no corpus, schema or production codec change.
Tests and actual results: 3,854 built-ins, 9 categories, 1 custom question, 3,855 unified questions. No cross-language answer-key divergence and no real correct-key conflict. 24 legacy records have invalid correct keys and 2,700 language entries are absent; 9 custom translations are missing.
Measurements: v3 pretty 7,776,211 B; v3 compact 7,613,410 B; v4 language-first compact 7,598,871 B; v4 answer-first compact 7,549,138 B; v4 answer-first pretty 7,648,563 B.
Compatibility impact: v4 would need a new writer and a legacy adapter; per-language correct cells must stay in TinyBase schema 4.
Unresolved issues: 64,272 B (0.84%) over compact v3 is not enough to justify a format change; invalid-key legacy records need a separate answer-data task.
Handoff interface: bench/unified-model.ts proposal, bench/model-audit.ts audit in /home/alapet/worktrees/react-spa2023-opt-a4.
```

```text
Agent: 5
Status: PARTIAL (phone and browser busy-state verification open)
Base revision: 9704c98
Files changed: bench/acceptance/compare.ts, src/lib/db/export-acceptance.test.ts
Changes: independent export/import acceptance checks.
Tests and actual results: baseline vs optimized archives have equal parsed content, equal media bytes, 0 duplicate groups in the candidate, and no failures. The integrated acceptance suite has 7 tests and passes.
Measurements: ZIP −525,729 B, JSON −9,214 B, entries −18, image entries −18.
Compatibility impact: v1/v2/v3 import tests and the per-language correct-key preservation test pass in the full suite.
Unresolved issues: no physical phone; the export/import busy state was not rechecked in a browser this session.
Handoff interface: vp run bench:acceptance <optimized.zip> in /home/alapet/worktrees/react-spa2023-opt-a5.
```

## Verification

- `vp run check`: exit 0 (format, lint and type check).
- `vp test`: 58 files, 466 tests, exit 0.
- `vp build`: exit 0.
- Bundle audit `rg -l '__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED|react-dom' dist/**/*.js`: no matches (rg exit 1, expected).
- Acceptance comparison: `failures: []`, candidate duplicate groups 0, content fingerprints equal.
- Not measured: full TinyBase import time (only ZIP parse measured), peak memory, physical-phone behavior.

## Files

- `src/lib/db/zip.ts`: global image registry and level 6 image entries.
- `src/lib/db/media.ts`: exported `hashContentBytes`.
- `src/lib/db/zip.test.ts`: dedupe, short-path, single-read and compatibility tests.
- `src/lib/db/export-acceptance.test.ts`: independent acceptance tests.
- `bench/export-fixture.ts`: deterministic export fixture.
