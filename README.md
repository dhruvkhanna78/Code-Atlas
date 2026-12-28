# CodeAtlas

**Understand any codebase through interactive dependency graphs and AI-powered code exploration.**

CodeAtlas is a codebase analysis tool that helps developers understand unfamiliar repositories. Instead of manually navigating files and tracing dependencies, developers can ingest a GitHub repository, explore its structure visually, inspect symbols, ask questions about the code, and analyze the potential impact of code changes.

## Overview

Understanding an unfamiliar codebase can be time-consuming. Developers often need to jump between multiple files to understand how modules interact, where functions are defined, and how changes in one part of the application might affect another.

CodeAtlas aims to simplify this process by combining:

- **Repository Ingestion:** Clone and analyze a GitHub repository.
- **Code Parsing:** Extract file and symbol information from source files.
- **Dependency Visualization:** Explore relationships between files and symbols through interactive graphs.
- **AI-powered Code Q&A:** Ask questions about the repository using Retrieval-Augmented Generation (RAG).
- **Impact Analysis:** Explore dependencies and understand the potential impact of code changes.

## Features

### 1. Repository Ingestion
- Accept a GitHub repository URL.
- Clone the repository using `simple-git`.
- Discover and process source files.
- Apply repository file-discovery and ignore rules.
- Parse repository files for further analysis.

### 2. Code Parsing
- Parse JavaScript and TypeScript source files using `typescript-estree`.
- Extract symbols and import relationships.
- Identify relationships between files and their declarations.
- Handle parsing errors without necessarily failing the entire ingestion process.

### 3. Dependency Graph Visualization
- Generate file-level dependency graphs.
- Explore symbol-level relationships.
- Visualize imports and other supported relationships.
- Inspect connections between files and symbols.

### 4. AI-powered Code Q&A (RAG)
- Ask natural-language questions about an ingested repository.
- Split source code into smaller chunks.
- Generate embeddings for code chunks using Gemini.
- Retrieve relevant code context using embedding similarity.
- Pass retrieved context to the Gemini text model to generate answers.

The goal is to ground AI responses in the actual repository rather than relying only on general model knowledge.

### 5. Impact Analysis
- Analyze the potential impact of changes to selected code.
- Use available dependency information to explore related parts of the codebase.
- Help developers identify areas that may require additional review.

## Architecture

CodeAtlas follows a monorepo architecture with separate frontend, backend, and shared packages.

```text
CodeAtlas/
│
├── apps/
│   ├── web/                     # React frontend
│   │   └── src/
│   │       ├── features/
│   │       ├── components/
│   │       ├── pages/
│   │       └── ...
│   │
│   └── backend/                 # Express backend
│       └── src/
│           ├── ingestion/
│           ├── parsing/
│           ├── graph/
│           ├── qa/
│           ├── api/
│           └── store/
│
├── packages/
│   └── shared/                  # Shared TypeScript contracts
│
├── package.json
└── README.md
```

### High-Level Data Flow

```mermaid
flowchart TD
    A[GitHub Repository URL] --> B[Repository Ingestion]
    B --> C[Clone Repository]
    C --> D[Discover Source Files]
    D --> E[Parse Files]
    E --> F[Extract Symbols and Imports]
    F --> G[Build Dependency Graph]
    F --> H[Chunk Source Code]
    H --> I[Generate Embeddings]
    I --> J[Repository Index]
    G --> K[In-Memory Repository Store]
    J --> K
    K --> L[Frontend]
    L --> M[Graph Exploration]
    L --> N[AI Code Q&A]
    L --> O[Impact Analysis]
```

### Backend Architecture

The backend is organized around distinct responsibilities:

| Module | Responsibility |
|---|---|
| `ingestion/` | Repository cloning and file discovery |
| `parsing/` | Source-code parsing and symbol extraction |
| `graph/` | Dependency graph construction |
| `qa/` | Embeddings, AI generation, retrieval and Q&A |
| `store/` | Repository data management |
| `api/` | HTTP routes and request handling |

### RAG Pipeline

The AI-powered Q&A workflow follows these stages:

1. **Chunking:** Split source code into manageable chunks.
2. **Embedding:** Convert chunks into vector representations using Gemini.
3. **Retrieval:** Find relevant chunks based on the user's question.
4. **Generation:** Provide retrieved context to the Gemini model to generate an answer.

This approach helps the AI focus on relevant code instead of sending the entire repository with every question.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express |
| Language | TypeScript |
| Monorepo | npm Workspaces |
| Code Parsing | typescript-estree |
| Git Operations | simple-git |
| Graph Engine | Graphology |
| AI / LLM | Google Gemini |
| Embeddings | Gemini Embedding API |
| API Communication | REST APIs |
| Deployment | Render |

## Getting Started

### Prerequisites

- Node.js
- npm
- Git
- Google Gemini API key (required for AI-powered features)

### 1. Clone the Repository

```bash
git clone https://github.com/dhruvkhanna78/Code-Atlas.git

cd Code-Atlas
```

### 2. Install Dependencies

Install dependencies from the monorepo root:

```bash
npm install
```

### 3. Configure Environment Variables

Configure the backend environment variables.

Create an `.env` file in the backend workspace or monorepo root:

```env
PORT=3001
CORS_ORIGIN=http://localhost:5173

GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash

REPO_TTL_MS=1800000
```

Configure the frontend environment in `apps/web/.env.development`:

```env
VITE_API_BASE_URL=
```

An empty API base URL allows local API requests to use the Vite development proxy.

**Important:** Never commit your actual `.env` files or expose API keys in frontend environment variables.

### 4. Run the Application

From the monorepo root:

```bash
npm run dev
```

This starts the frontend and backend development servers concurrently.

Default local addresses:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3001`
- Health Check: `http://localhost:3001/api/health`

### 5. Build the Project

```bash
npm run build
```

The root build script builds the shared package, backend, and frontend in sequence.

### 6. Run Tests

```bash
npm test
```

## API Endpoints

The backend exposes REST endpoints for repository management, graph exploration, AI Q&A, and impact analysis.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Backend health check |
| POST | `/api/repos` | Ingest a repository |
| GET | `/api/repos` | List ingested repositories |
| DELETE | `/api/repos/:repoId` | Delete a repository |
| GET | `/api/repos/:repoId/graph` | Retrieve dependency graph |
| GET | `/api/repos/:repoId/files` | Retrieve repository files |
| GET | `/api/repos/:repoId/symbols` | Retrieve repository symbols |
| POST | `/api/repos/:repoId/ask` | Ask questions about a repository |
| POST | `/api/repos/:repoId/impact` | Analyze potential change impact |

## Deployment

The application is deployed using Render.

- **Frontend:** [CodeAtlas Web](https://code-atlas-fhx1.onrender.com)
- **Backend:** [CodeAtlas API](https://code-atlas-backend.onrender.com)
- **Health Check:** [Backend Health](https://code-atlas-backend.onrender.com/api/health)

### Production Environment Variables

Frontend:

```env
VITE_API_BASE_URL=https://code-atlas-backend.onrender.com
```

Backend:

```env
CORS_ORIGIN=https://code-atlas-fhx1.onrender.com
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash
```

The frontend API base URL is configured through Vite environment variables, while the backend uses environment variables for its runtime configuration.

## Current Limitations

CodeAtlas is an actively developed learning project. Some current limitations include:

- Repository state is maintained in memory rather than persistent database storage.
- Ingested repository data can be lost when the backend restarts or the repository's configured TTL expires.
- AI-powered features depend on the availability and configuration of the Gemini API.
- Parsing and dependency resolution depend on the supported source syntax and available information.
- The application does not currently provide a persistent multi-user repository workspace.

## Future Improvements

Potential areas for further development:

- Persistent repository storage.
- Improved symbol and function-call resolution.
- Support for additional programming languages.
- More advanced dependency and impact analysis.
- Improved mobile-responsive interface.
- Better test coverage and end-to-end testing.
- Performance optimization for larger repositories.

## Learning Objectives

This project explores practical concepts in:

- Full-stack application architecture.
- Monorepo organization and shared TypeScript contracts.
- Git-based repository ingestion.
- Abstract syntax tree (AST) parsing.
- Dependency graph construction.
- REST API design.
- Embeddings and vector similarity search.
- Retrieval-Augmented Generation (RAG).
- Integration of external AI APIs.
- Deployment and environment configuration.

## Live Demo

Explore the deployed application:

**[Launch CodeAtlas](https://code-atlas-fhx1.onrender.com)**

[Backend API](https://code-atlas-backend.onrender.com/api/health)

## Author

**Dhruv Khanna**

GitHub: [@dhruvkhanna78](https://github.com/dhruvkhanna78)

---

*CodeAtlas is a learning project built to explore codebase analysis, dependency visualization, and AI-assisted software understanding.*
