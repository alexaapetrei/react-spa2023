# Project Rules: react-spa2023

## 1. Repository and Workspace Identity

- Put all new work in `/home/alapet/dev/react-spa2023`.
- Use the `project-infinity-bears` mirror for deployment only. Do not make edits in the mirror checkout.
- Before you edit any file, run `git rev-parse --show-toplevel` and `git branch --show-current` to confirm your directory and branch.
- Check `package.json` for installed package versions before you write code.

## 2. Search and Type Inspection Tools

- Never use legacy `grep`.
- When `fff` is available, use it for fuzzy file discovery and general symbol searches in `src/`.
- Use `rg` for complex regular expressions, short exact tokens, fresh git worktrees, `node_modules`, build output (`dist`), and command output filters.
- When `ts.type_at` is available, use it for type questions.
- Do not search `node_modules` broadly. If `ts.type_at` is not available, read at most the single resolved `.d.ts` file.

## 3. Runtime Traps (Not Visible in Types)

- **Window events in tests:** Do not use `play.fire` to test `window` listeners. Use `TestGlobalEvents.fire("window", event, payload)` with `TestGlobalEvents.layer`.
- **Animation scheduling:** Do not use `HtmlScheduler` for animations. It adds a task hop on each frame.
- **Store isolation:** Provide one store to every service that touches it. `UserData.layerFor(store)` alone is not enough; also provide `UserStore.layerFor(store)` to `UserData` and the media store. Use a fresh layer for each app or test.
- **Browser history state:** Store only minimal route keys in `history.state`. Never store TinyBase snapshots or large objects in `history.state`.
- **Back navigation state:** Do not restore transient drawer open or peek state when the user presses browser `Back`.

## 4. Architecture and UI Rules

- **Zero React in the bundle:** Do not import `react` or `react-dom` in `src/app`, `src/lib`, or any runtime module.
- **CSS owns motion; the Model owns state:**
  - The Effect UI Model owns discrete state only (for example: `closed`, `peek`, `open`).
  - CSS transitions and CSS `linear()` spring curves own all motion.
  - Do not run 60 fps `update` loops, `requestAnimationFrame` loops in the Model, or module-scoped animation subscriptions.
  - Pointer handlers can track finger position during an active drag, then hand off to CSS `linear()` on release.
- **Accessibility and mobile layout:**
  - Use valid ARIA roles and attributes. Do not build fake `tablist` elements.
  - Check touch hit areas, overflow clipping, and grip placement at a 390 px mobile viewport width.
- **Design before code for custom UI:**
  - Write a short interaction specification before you write application state code for a complex UI component.
  - Lock all discrete states, open and close triggers, gesture thresholds, anchor positions, and closed-bar behavior first.
  - Test CSS motion and hit areas in a minimal standalone prototype before you connect the Effect UI Model.

## 5. Multi-Agent Waves and Git Worktrees

- **Single-agent tasks:** A single agent stays in the main checkout (`/home/alapet/dev/react-spa2023`).
- **Three-Phase Workflow for parallel waves:**
  1. **Read-Only Audit:** Run 2 to 4 read-only auditor agents to find state leaks, bundle boundary problems, and edge cases. Lock the specification before any agent edits code.
  2. **Isolated Wave Build:** Split edits into disjoint file slices. Use per-agent worktrees for parallel edit waves (`git worktree add /home/alapet/worktrees/react-spa2023-<wave>-<slice> -b <wave>-<slice> main`). Branch from `main` unless the slice depends on unmerged work. Never run parallel edit agents in the same shared worktree.
  3. **Independent Supervision:** Run one supervisor agent in a clean context to check the merged diff against the specification and run the full gate.
- **Worktree Cleanup:**
  - After the coordinator merges a slice branch, remove the worktree (`git worktree remove /home/alapet/worktrees/react-spa2023-<wave>-<slice>`) and delete the temporary branch immediately.
  - Clean up leftover detached worktrees after merge.

## 6. Verification Gates

- **Subagent Handoff Rule:** Subagents must run scoped checks for their assigned files. Report the exact command and exit code. A scoped run is not the full gate.
- **Test strategy (measured Dec 2026: 62 files, 497 tests, 4 cores):**
  - Assert outcomes, not plumbing. Play tests assert what the user sees (`data-*` state, text, focus, geometry); message counts belong in `*.story.test.ts`. Do not assert Tailwind class substrings.
  - Reset shared globals in `src/test/setup.ts` (`matchMedia`, `elementFromPoint`, `localStorage`, `body` style). Keep no mutable module-level state; a test that passes only in one order is broken.
  - While editing, run `vp check` only. Run `vp test` once on the final tree before a commit or handoff; the suite is slow and its output floods context.
  - Match the check to the change. A CSS, layout or motion edit is verified by measuring the live page (`getBoundingClientRect`, computed style), not by the suite. Run the suite for logic and state changes, and once more before handoff or push.
  - `test.pool: "threads"` with 2 workers measured 82s to 68s wall, 497 passing.
  - Fewer workers never saves wall time: 1 worker measured 108s wall and 131s CPU against 82s and 174s for 2 workers. Lower CPU only, at a slower gate.
  - `--no-isolate` measured 20s wall and 39s CPU and is not safe yet: module state leaks and 5 `ZipPanel.play.test.ts` tests fail in 2 of 3 runs. Do not enable it before the zip path is isolation-safe.
  - 38 of 62 test files never touch the DOM yet boot jsdom. Moving them to `environment: "node"` needs a setup file that does not touch `localStorage`.
- **Linting architecture:** Vite+ is the primary toolchain and Ultracite is the single primary linting and formatting preset provider. Keep Ultracite core plus the React, TanStack, and Vitest presets. Do not add another independent opinionated lint preset without approval. Do not install standalone Oxlint or Oxfmt without a verified requirement.
- **Type-aware linting is mandatory:** keep `lint.options.typeAware` and `lint.options.typeCheck` enabled and run `vp check`.
- **Documented exceptions (do not widen without approval):**
  - `no-redeclare` is off for `**/*.{ts,tsx}`. Ultracite's base rule does not model TypeScript value/type declaration merging, so it reports legal `const X` + `type X` pairs; TypeScript still catches real redeclarations.
  - `typescript/promise-function-async` is off in `src/lib/db/media.ts`, `src/app/services/user-data.ts`, and `src/lib/db/custom-questions.ts`. Ultracite's `promise-function-async` plus `require-await` / `return-await: always` can only be satisfied by `async` wrappers and `return await`, which change Promise identity and scheduling. These files intentionally forward existing promises.
  - `src/lib/db/media.ts` sets `typescript/return-await` to `in-try-catch` so `put` returns its shared pending promise without an extra `await`.
- **Correctness before style:** Never weaken application type safety, runtime validation, test coverage, or functional correctness to satisfy linting rules. Keep type-aware linting enabled. Resolve genuine conflicts between linting presets through documented, narrowly scoped configuration changes that require approval. Correct application defects rather than suppressing diagnostics. Code correctness takes priority over stylistic linting requirements.
- **Coordinator Full Gate:** The coordinator owns the full integration gate. A task is complete only when all four checks below pass and report their exact command and exit code:
  1. `vp check` (format, lint, type check) exits with code 0.
  2. `vp test` (full Vitest suite) exits with code 0.
  3. `vp build` exits with code 0.
  4. Bundle audit on `dist`: `rg -l '__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED|react-dom' dist/**/*.js` returns no output (exit code 1 is expected; any match fails the gate; do not rely on `src` import searches).
- **Browser Verification:**
  - Confirm the dev server serves fresh modules after edits (hard-reload the page or check module timestamps).
  - Attach real evidence for UI and persistence changes: offline cold start, two-tab TinyBase sync, storage quota limits, and 390 px mobile gestures.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+ release. Add a tool name to select part of the graph. For example, run `vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use `vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

# Ultracite Code Standards

This project uses **Ultracite**, a zero-config preset that enforces strict code quality standards through automated formatting and linting.

## Quick Reference

- **Format code**: `vp fmt`
- **Check for issues**: `vp check`
- **Automatic corrections**: `vp check --fix`
- **Lint only**: `vp lint` / `vp lint --fix`
- **Format check**: `vp fmt --check`

Oxlint + Oxfmt (the underlying engine) provides robust linting and formatting. Most issues are automatically fixable.

---

## Core Principles

Write code that is **accessible, performant, type-safe, and maintainable**. Focus on clarity and explicit intent over brevity.

### Type Safety & Explicitness

- Use explicit types for function parameters and return values when they enhance clarity
- Prefer `unknown` over `any` when the type is genuinely unknown
- Use const assertions (`as const`) for immutable values and literal types
- Leverage TypeScript's type narrowing instead of type assertions
- Use meaningful variable names instead of magic numbers - extract constants with descriptive names

### Modern JavaScript/TypeScript

- Write functions as arrow functions assigned to `const`, and define them above where they're used
- Prefer `for...of` loops over `.forEach()` and indexed `for` loops
- Use optional chaining (`?.`) and nullish coalescing (`??`) for safer property access
- Prefer template literals over string concatenation
- Use destructuring for object and array assignments
- Use `const` by default, `let` only when reassignment is needed, never `var`

### Async & Promises

- Always `await` promises in async functions - don't forget to use the return value
- Use `async/await` syntax instead of promise chains for better readability
- Handle errors appropriately in async code with try-catch blocks
- Don't use async functions as Promise executors

### Accessibility

- Use semantic HTML first; add ARIA only when no native element fits
- Provide meaningful alt text for images
- Use proper heading hierarchy
- Add labels for form inputs
- Make anything clickable a `<button>` or a link, so it works from the keyboard; don't add key handlers to a `<div>`
- Use semantic elements (`<button>`, `<nav>`, etc.) instead of divs with roles

### Error Handling & Debugging

- Remove `console.log`, `debugger`, and `alert` statements from production code
- Throw `Error` objects with descriptive messages, not strings or other values
- Use `try-catch` blocks meaningfully - don't catch errors just to rethrow them
- Prefer early returns over nested conditionals for error cases

### Code Organization

- Keep functions focused and under reasonable cognitive complexity limits
- Extract complex conditions into well-named boolean variables
- Use early returns to reduce nesting, and put braces around every `if` body, including a one-line guard
- Use a single ternary for a choice between two values. For three or more outcomes, use early returns or a lookup; never nest ternaries
- Group related code together and separate concerns
- Avoid import cycles; move shared code into a module both sides import
- Don't leave TODO or FIXME comments in new code. For an existing one, do the task, delete it if it's done, or leave it; never reword it to get past the linter

### Security

- Add `rel="noopener noreferrer"` when using `target="_blank"` on links
- Avoid `dangerouslySetInnerHTML` unless absolutely necessary
- Don't use `eval()` or assign directly to `document.cookie`
- Validate and sanitize user input

### Performance

- Avoid spread syntax in accumulators within loops
- Use top-level regex literals instead of creating them in loops, unless the regex has the `g` or `y` flag (a shared one keeps its position between calls)
- Avoid barrel files (index files that only re-export other modules) inside an app; a package's entry point is fine
- Use proper image components (e.g., Next.js `<Image>`) over `<img>` tags

### Framework-Specific Guidance

**Next.js:**

- Use Next.js `<Image>` component for images
- Use `next/head` or App Router metadata API for head elements
- Use Server Components for async data fetching instead of async Client Components

**Solid/Svelte/Vue/Qwik:**

- Use `class` and `for` attributes (not `className` or `htmlFor`)

---

## Testing

- Write assertions inside `it()` or `test()` blocks
- Avoid done callbacks in async tests - use async/await instead
- Don't use `.only` or `.skip` in committed code
- Keep test suites reasonably flat - avoid excessive `describe` nesting

## When Oxlint + Oxfmt Can't Help

Oxlint + Oxfmt will catch most mechanical issues automatically. Focus your attention on:

1. **Business logic correctness** - Oxlint + Oxfmt can't validate your algorithms
2. **Meaningful naming** - Use descriptive names for functions, variables, and types
3. **Architecture decisions** - Component structure, data flow, and API design
4. **Edge cases** - Handle boundary conditions and error states
5. **User experience** - Accessibility, performance, and usability considerations
6. **Documentation** - Add comments for complex logic, but prefer self-documenting code

---

Most formatting and common issues are automatically fixed by Oxlint + Oxfmt. Run `vp check --fix` before committing to ensure compliance.
