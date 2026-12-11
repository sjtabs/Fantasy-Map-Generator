Azgaar's Fantasy Map Generator is a web application for procedurally generating, editing, and visualizing fantasy maps. Read `CONTEXT.md` in the root first, and consult `docs/architecture/architecture.md` and `docs/architecture/data-model.md` for deeper domain context.

## Fork Contract (`custom-worldgen`)

- **Physical Substrate Boundary**: Procedural world generation halts after step `ice` (grid, heightmap, lakes, coordinates, temperature, precipitation, repacked coastal graph, rivers, biomes, features, sea ice). Everything after `ice` (FMG's built-in `goods`, `cultures`, `religions`, `burgs`, `states`, `economy`, `military`) is being replaced by a custom historical model.
- **Protected Zone (Read-Only by Default)**: Do NOT modify `src/model/graph/*` or `src/model/physical/*` unless explicitly listed in the current task's Touch Zone. New historical or ecological systems read `grid` and `pack` after `ice` and must never leak historical logic back into terrain or climate generation.
- **No FMG Culture/Religion Coupling**: Do not couple new systems to `pack.cultures`, `pack.religions`, or FMG's default `GOODS_DATA` ontology unless explicitly instructed.
- **Touch Zone Discipline**: Only edit files explicitly named in the task prompt. No drive-by refactors, no unrequested UI controls, and no placeholder/stub math where real logic was requested.
- **Verification Gate**: After every change, run:
  1. `npx tsc --noEmit`
  2. Targeted unit tests (`npx vitest run <changed-test-files>`)
  3. `npm run lint`
  Never run Playwright (`npm run test:e2e`) unless explicitly asked.
- **Browser Sanity**: Any change affecting map generation or `pack` shape must leave `Layers.drawAll()`, `registerMap()`, and `.map` serialization working without throwing.
