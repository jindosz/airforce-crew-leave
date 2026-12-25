# AirForce Crew Leave Planner PWA Implementation Plan

> Spec: `docs/superpowers/specs/2026-12-25-airforce-crew-leave-design.md`

- [x] Step 1: Repository scaffolding, PWA config, icons, docs, GitHub Pages workflow
- [x] Step 2: Domain engine with strict TDD (`date`, `cohorts`, `service`, `blocks`, `grants`, `allocate`, `validate`)
- [x] Step 3: Offline storage (`schema`, `db`, `mirror`, `backup`) with TDD (`fake-indexeddb`)
- [x] Step 4: Predy palette/layout/importer/exporter with synthetic + real 878기 sample verification
- [x] Step 5: Responsive iPad/Galaxy/iPhone/Desktop UI components + integration tests
- [x] Step 6: Full verification (`vitest`, `tsc --noEmit`, `vite build`, real image parse), Claude Opus 5.6 final code review & re-review fixes
