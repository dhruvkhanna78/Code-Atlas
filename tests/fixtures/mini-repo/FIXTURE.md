# mini-repo Test Fixture

Deterministic multi-module repository fixture for Code Atlas integration testing:
- **30 TypeScript (`.ts`) files** across `src/core/`, `src/utils/`, `src/services/`, and `src/api/`
- **5 JavaScript (`.js`) files** under `src/legacy/` using CommonJS `require` / `module.exports`
- Intentional sibling functions (e.g., `formatCurrency` vs `formatDate` in `src/utils/format.ts`) to verify `contains`-edge asymmetry during change-impact traversal.
- Layered call chains (`api/orderRoutes.ts` → `services/orderService.ts` → `core/pricing.ts` → `utils/math.ts`) to verify direct vs transitive impact.
- Re-export barrel (`src/core/index.ts`) to verify barrel import/call resolution.
- Includes `.gitignore` ignoring `ignored/` and a `README.md` that must be skipped by extension filtering.
