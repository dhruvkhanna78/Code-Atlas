import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { RepoStore } from './store/repoStore.js';
import { IngestService } from './ingestion/ingestService.js';
import { parseRepositoryFiles } from './parsing/parseFile.js';
import { buildDependencyGraph } from './graph/buildGraph.js';
import { GeminiEmbeddingProvider } from './qa/embeddings.js';
import { GeminiTextClient } from './qa/geminiClient.js';
import { AskService } from './qa/askService.js';

const config = loadConfig();
const store = new RepoStore(config.repoTtlMs);
const embeddingProvider = config.geminiApiKey
  ? new GeminiEmbeddingProvider(config.geminiApiKey)
  : undefined;
const textGenerator = config.geminiApiKey
  ? new GeminiTextClient(config.geminiApiKey, config.geminiModel)
  : undefined;
const askService = new AskService({ embeddingProvider, textGenerator });

const ingestService = new IngestService({
  store,
  onIngested: async (record) => {
    const { parsedFiles, parseErrorCount } = parseRepositoryFiles(record.files);
    record.parsedFiles = parsedFiles;
    record.parseErrorCount = parseErrorCount;
    const { graph, graphData } = buildDependencyGraph(record.files, parsedFiles);
    record.graph = graph;
    record.graphData = graphData;
    await askService.indexRepository(record);
  },
});
const app = createApp(config, { store, ingestService, askService, textGenerator });

const PORT = process.env.PORT || config.port;

app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(
    `[code-atlas-backend] Listening on port ${PORT} (AI configured: ${Boolean(config.geminiApiKey)})`,
  );
});
