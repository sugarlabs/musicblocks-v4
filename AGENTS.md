# AGENTS.md

Guidance for AI coding agents working in this repository. `CLAUDE.md` imports this file.

When a request breaks one of the rules below, stop, name the rule, and offer the compliant
alternative. Do not work around a rule silently.

## Project overview

Music Blocks v4 is a client-side web application written in TypeScript and React, bundled by
Vite, and organized as an npm workspaces monorepo managed by Lerna. Requires Node 24+ and
npm 11+. The default branch is `develop`.

## Core rules

1. Only work on an issue assigned to the user. Check with
   `gh issue view <n> --json assignees,state`. If it is unassigned, tell the user to comment
   `/assign` on the issue. If it is assigned to someone else, stop.
2. Check for an open pull request on the same issue before writing code:
   `gh pr list --state open --search "<n>"`. If one exists, stop and tell the user.
3. Branch from `develop` and open the pull request against `develop`. Prefix the branch with
   the issue number, for example `#100-patch-foobar`. Never commit to `develop` directly.
4. Keep a pull request under roughly 200 changed lines and on one concern. If the work is
   larger, propose a split into a series of pull requests before writing it.
5. Change only what the issue asks for. No unrelated refactors, renames, formatting sweeps or
   dependency bumps.
6. Do not commit, push or open a pull request without explicit approval from the user.
7. Do not revert, stash, reset or overwrite changes you did not make. Stage files by name;
   never `git add -A` or `git add .`.
8. Use npm. Do not use Yarn, pnpm or Bun, and do not add other lockfiles.
9. Run the checks in "Validation" before reporting work as done, and report failures with
   their output.
10. The user must be able to explain the change in review. Explain what changed and why.

## Ask first

Get a clear yes from the user before:

- Adding, removing or upgrading a dependency, or changing `package-lock.json`.
- Changing more than one workspace package in one pull request.
- Editing anything under `.github/`.
- Editing root config: `tsconfig.json`, `vitest.config.ts`, `.eslintrc.js`,
  `prettier.config.mjs`, `lerna.json`, `.markdownlint.jsonc`, `.textlintrc.json`.
- Deleting or renaming files or public exports.
- Changing an IR or AST shape shared between `modules/program` and `modules/runtime`.
- Working in a legacy module (see "Where to work").

## Never

- Use `--no-verify`, or force push to a shared branch. Force pushing the user's own branch is
  allowed only to re-sign commits as described in `CONTRIBUTING.md`, and only with approval.
- Make an unsigned commit, pass `--no-gpg-sign`, or change the user's Git signing config. If
  signing is not set up, point the user to "Signed commits" in `CONTRIBUTING.md`.
- Silence a failing check: no new `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `any`
  casts, or `.skip` / `.only` in tests. Fix the cause.
- Weaken or delete an existing test to make it pass. If a test is wrong, explain why first.
- Edit or commit generated output (`dist/`, `build/`, `coverage/`, `storybook/`).
- Commit secrets or `.env*.local` files.
- Add lines that hide code behind long runs of whitespace. CI rejects them
  (`.github/scripts/check-padding.sh`).
- Add files the issue did not ask for, such as new documentation or scratch files.
- Post comments, reviews or `/assign` on GitHub on the user's behalf without approval.

## Commands

Install with `npm ci`. Root scripts run in every workspace through Lerna:

```bash
npm run serve      # app dev server at localhost:5173
npm run build      # production build of the app
npm run preview    # serve the build at localhost:4173
npm run check      # tsc in every workspace
npm run lint       # eslint per workspace, markdownlint and textlint on all Markdown
npm run test       # vitest in every workspace that has tests
```

Prefer scoped runs while iterating, from the package directory:

```bash
cd modules/runtime && npx vitest run                                      # one package
cd modules/runtime && npx vitest run src/interpreter/interpreter.spec.ts  # one file
cd modules/runtime && npx vitest run -t "test name"                       # one test
cd modules/runtime && npx tsc --noEmit                                    # types
npx eslint modules/runtime/src                                            # lint
```

Dev harnesses:

- Masonry: `cd modules/masonry && npm run playground2` (localhost:5602). Register new pages in
  `src/playground/pages/index.ts`.
- Singer: `cd modules/singer && npm run playground` (localhost:5601).

## Validation

Before reporting work as done:

1. Format changed files: `npx prettier -w <files>`.
2. Run scoped `tsc`, `eslint` and `vitest` for each package touched.
3. Run `npm run check`, `npm run lint`, `npm run test` and `npm run build`, which are what CI
   runs on every pull request.
4. For UI changes, run the dev server or playground and confirm the behavior. The pull request
   needs before and after screenshots or a recording.

The lint job's textlint `no-dead-link` rule fetches external URLs and can fail on a 503 that
the change did not cause. Re-run the job instead of editing Markdown.

## Architecture

Workspaces are `lib/*` (shared infrastructure), `modules/*` (features) and `app/` (assembles
them). Packages import each other by name (`@sugarlabs/mb4-*`).

- **App shell.** `app/src/index.ts` loads a config preset (`app/src/config/preset/`, chosen by
  `VITE_CONFIG_PRESET` in `app/env/`), shows a splash screen, then dynamically imports the
  enabled components. `app/src/components.ts` is the component manifest: dependencies, feature
  flags, i18n strings, asset IDs and an `importFunc` per component. Each component exports
  `mount()` and `setup()`. Shared component types live in the root `@types/` and are imported
  as `#/@types/...` through tsconfig `paths`.
- **Libs.** `lib/view` (view toolkit), `lib/config`, `lib/events` (event bus between
  components), `lib/i18n`, `lib/assets` (asset manifest and loaders), `lib/transport`,
  `lib/components` (shared React widgets).
- **Language pipeline**, not yet wired into the app:
  - `modules/program`: AST node classes (`src/ast/`) and a `Parser` and `Compiler`
    (`src/compiler/`) that lower an AST `Program` to an `IRProgram` of basic blocks.
  - `modules/runtime`: the `IRInterpreter` (`src/interpreter/`) runs IR from the `start1` or
    `start2` entry function. `src/execution/` holds scopes and the external function registry.
    `src/music/` holds musical state (`MusicContext`) and note events.
  - `modules/masonry`: the drag and drop brick workspace. Read `modules/masonry/docs/` before
    changing brick, tower or workspace behavior.
- **Components.** `modules/singer` (music theory, temperaments, Tone.js synth),
  `modules/painter` (turtle graphics), `modules/menu` and `modules/editor`.

### Music architecture

These decisions are settled. Changing them needs a discussion, not a pull request.

- Music state (key, mode, movable do, temperament, octave, volume, instrument) is per thread
  and lives in the interpreter's execution context.
- Pitch resolves to Hz when the note event is generated, using singer's `KeySignature` and
  `Temperament`. The runtime keeps plain descriptors until then and does not hold singer
  objects.
- Note events carry both Hz and the symbolic pitch (name, octave, cents).
- Scheduling uses virtual time. Do not add wall-clock timing.
- Musical behavior follows Music Blocks v3 (`sugarlabs/musicblocks`) unless an issue says
  otherwise.

## Where to work

- Active: `modules/masonry`, `modules/program`, `modules/runtime`, `modules/singer`, `lib/*`,
  `app/`.
- Legacy (ask first, do not copy patterns from them): `modules/engine.old`,
  `modules/code-builder`, `modules/masonry/src.old`. Singer still imports element types from
  `engine.old`, so do not break them.

## Gotchas

- `modules/program` imports IR types from runtime by relative path
  (`../../../runtime/src/interpreter/...`). A change to runtime IR files can break the
  compiler; run the tests of both packages.
- Tests are only collected from `src/**/*.{test,spec}.*`. A test elsewhere is ignored.
- Masonry runs `*.spec.ts` in Node and `*.spec.tsx` in jsdom. A React test with a `.ts`
  extension has no DOM and fails.
- `#/@types/...` resolves through each package's `tsconfig.json` `paths`. A new package that
  uses shared types needs that mapping.
- Unused variables and parameters prefixed with `_` are allowed by ESLint.

## Code conventions

- Prettier: 4 space indent (2 for TSX, JSON, YAML, SCSS, CSS and HTML), single quotes,
  semicolons, trailing commas, print width 100.
- `camelCase` for filenames and identifiers, `PascalCase` for classes and components and
  their files, `UPPER_CASE` for constants.
- Strict TypeScript. Avoid `any`.
- New exported functions, classes, methods and types get TSDoc.
- Keep comments short and about why. No commented-out code.
- Put tests next to the code as `*.spec.ts` (`*.spec.tsx` for React). Behavior changes need
  tests.
- Match the style of the surrounding file.

## Commits and pull requests

- Commit format: `#123 | feat(scope): add toolbar button`. One concept per commit.
- Every commit is signed and shows as Verified on GitHub.
- Open the pull request against `develop`, as a draft while in progress.
- Fill in every section of `.github/pull_request_template.md`, put `closes #N` under
  "Closes", and remove sections that do not apply.
- Answer "Did you use an LLM?" in the template honestly and name the tool.
- List the commands run under "Testing Performed", and note any check not run.
