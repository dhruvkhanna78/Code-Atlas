# Code Atlas

AI-powered JavaScript/TypeScript repository understanding and change-impact analysis tool.

## Stack
- Monorepo: npm workspaces (`packages/shared`, `apps/backend`, `apps/web`)
- Frontend: React, Vite, TypeScript, Tailwind CSS v3, `@xyflow/react`
- Backend: Node.js, Express, TypeScript (`NodeNext`), `tsx`
- Parsing & Graph: `@typescript-eslint/typescript-estree`, Graphology `DirectedGraph`
- Ingestion & Diff: `simple-git`, `ignore`, `parse-diff`
- AI & Retrieval: `@google/genai`, `gemini-embedding-001` (768-dim, manually L2-normalized), in-memory hybrid vector + keyword retrieval
- Testing: Node built-in test runner (`node --import tsx --test`)

## Environment
Copy `.env.example` to `.env` and optionally set `GEMINI_API_KEY`.
Graph building and structured change-impact analysis work without Gemini.

## Commands
- `npm install` — install workspace dependencies
- `npm run build` — build `shared`, `backend`, and `web`
- `npm run dev` — run backend (`:3001`) and web (`:5173`) concurrently
- `npm test` — run workspace test suites
