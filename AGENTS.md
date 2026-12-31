# Project Engineering Guidelines

Revision: 2026-12-31-r1

Increment the revision on every change to this file; on a new date, use that date with `-r1`.

## Project

Guerra de Bases: mobile-first 3D real-time strategy game. TypeScript, Three.js, Vite, Capacitor. Players build and upgrade, produce units that fight automatically, and destroy the enemy base. Product and architecture details: `README.md`.

## Architecture invariants

- The custom ECS in `web/src/game/ecs/` is the source of truth for entity life and state. Do not add an ECS library.
- `web/src/game/**` never imports `three`, `rendering/`, `ui/` or `platform/`.
- `rendering/` and `ui/` read the ECS and never write it. Player and AI actions go through `web/src/game/commands/`; commands validate before writing.
- Menus and ordinary UI state stay outside the ECS. Static definitions stay separate from runtime state.
- Do not introduce Unity or migrate rendering engines without explicit authorization. Babylon.js is only a possible future replacement; build no adapter for it.

## Simulation and lifecycle

- Gameplay effects and timers use the simulation or game clock, never animations or frame counts.
- `BattleSimulation` uses a fixed step; `GameFrameLoop` owns scheduling and clamps the delta. Do not switch to `renderer.setAnimationLoop()`.
- Pause in background; resume without a large delta. Avoid unnecessary rendering while paused.

## Gameplay

- Do not change unlock rules, match-ending conditions or match duration without explicit authorization.
- Keep reward and balance values configurable; reward logic stays outside combat code.

## Code standards

- Application source is strict TypeScript: no `any`, non-null assertions or unnecessary casts; never weaken compiler settings.
- Make the smallest change that satisfies the request: no unrelated refactors, speculative features or silent balance changes. Keep compatibility unless a break is required.
- Extend existing code before adding; new dependencies need a demonstrated need.
- If a request conflicts with these rules, say so and choose the smallest safe change that meets it.

## Lint and type-safety policy

Applies to production code and tests.

- Do not use `void` merely to silence `no-floating-promises`; handle promise rejections explicitly or ask the user when the correct handling is uncertain.
- Never disable, weaken, bypass or reconfigure an enabled lint rule to make code pass.
- Never silence a diagnostic with `eslint-disable`, `oxlint-disable`, `@ts-ignore`, `@ts-nocheck` or `@ts-expect-error` without explicit user authorization.
- Never introduce `any`, unsafe casts or unnecessary type assertions to bypass type checking. Use correct types, generics, type guards, explicit error handling, or `unknown` with real narrowing and validation, never as a mechanical replacement for `any`.
- For a suspected false positive or a legitimate exception, stop, explain the diagnostic, the affected code and the alternatives, and ask before changing a rule or adding a suppression or exception.
- Only the user may authorize changes to lint rules, compiler settings or their enforcement. A difficult diagnostic, failing test or inconvenient rule is not permission.

## Mobile performance

- Mobile first: touch input, portrait and landscape. Visible UI text is Spanish.
- No per-frame allocations in hot paths; pool short-lived objects, reuse and dispose GPU resources, limit pixel ratio.
- Measure before optimizing. Targets: 60 FPS on capable phones, at least 30 on minimum devices, under 100 draw calls where practical.
- Assets: glTF/GLB, small textures, small initial bundle.

## Graphify prerequisite

- Graphify 0.9.31 is mandatory for developing this repository (not a game dependency). Upgrading it is a separate task.
- If the CLI is missing, fails or has another version, report it, give the fix (`uv tool install "graphifyy==0.9.31"`) and stop development work. Do not fall back to manual exploration.
- Before code navigation, if `graphify-out/graph.json` is missing or stale relative to the committed source, run `graphify update .` (ask first in read-only tasks); if that fails, stop. Do not manually refresh Graphify merely because source files have uncommitted changes; let the post-commit hook handle them.
- Exceptions: diagnosing Graphify itself, or the user explicitly asks not to use it.
- Husky hooks in `.husky/`: `pre-commit` requires Graphify 0.9.31 and the registered Graphify merge driver, then runs lint and typecheck. Graphify navigation exceptions do not waive these pre-commit requirements.
- `post-commit` and `post-checkout` attempt Graphify's asynchronous refresh. They do not run lint or typecheck. If Graphify is unavailable, they warn and exit successfully so an already completed Git operation is not reported as failed. Refresh failures are recorded in the Graphify log.
- `GRAPHIFY_SKIP_HOOK=1` skips only the automatic Graphify refresh in post-commit and post-checkout. Do not use it in the normal workflow. Use it only with explicit user authorization. If used, manually refresh Graphify afterward when an updated graph is required. It never skips pre-commit requirements, lint or typecheck.
- Never bypass project hooks using `--no-verify`, `HUSKY=0` or equivalent mechanisms without explicit user authorization.

## Codebase navigation

- Query Graphify before navigating source code, then confirm behaviour in the source, which is the final authority.
- Open plans, reports and handoffs under `docs/` only when the task needs them, and only the relevant parts. Completed plans are history; do not execute their steps.

## Tasks and reporting

- Do one authorized task at a time. Approval of an audit or plan does not authorize implementing it or starting the next task.
- Report changes, checks run, results and what was not run or verified. For roadmap work, also update the report and handoff, then stop for approval.
- Write reports and handoffs in Spanish.

## Git and existing changes

- Never stage, commit or push without explicit authorization.
- Preserve existing and unrelated changes. Stage explicit paths only, never `git add -A`.
- Work on `main` unless authorized otherwise; ask before creating a branch.

### Sequential commit workflow

Applies once the user has authorized commits; it grants no authorization by itself.

1. Work in small, logically coherent changes. A commit is one logical unit with every file needed to compile, not necessarily a single file.
2. Review the relevant diff before staging, and stage only reviewed files by explicit path, never with `git add .`, `git commit -a` or other broad staging. Keep unrelated or unreviewed changes out of the staging area.
3. Do not modify staged content. If a change is needed, review the new diff and stage it again before committing.
4. Commit each reviewed change before starting the next, so Husky's `pre-commit` runs.
5. If the hook fails, fix the cause, review the resulting diff, stage it again and retry.
6. After the commit, verify its contents and that nothing unintended remains staged.

`pre-commit` checks the working tree, not the staged snapshot. This workflow reduces that risk but does not guarantee that the committed content is what Oxlint and TypeScript checked.

## Verification

- `npm run check` (typecheck, Oxlint and tests, in that order); also `npm run build` when production code changes. Lint rules live in `.oxlintrc.json`.
- Add or update tests and docs when behaviour or architecture changes.
- Never claim a build, test, device or performance result you did not obtain. Desktop emulation is not device validation.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After code commits, rely on the automatic post-commit hook to refresh Graphify. Wait for the asynchronous refresh to finish and verify its result using the Graphify log and generated files. Do not routinely run `graphify update .` after a successful automatic refresh. Run it manually only if the hook fails, the graph remains missing or stale after the hook completes, or the user explicitly authorizes skipping the hook. Graphify refreshes modify generated files but never stage or commit them.