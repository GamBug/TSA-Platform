// Writes docs/question-bank/TSA_KNOWLEDGE_MAP.md from data/knowledge/tsa-knowledge-map.json; --check only compares.
import { readFile, writeFile } from 'node:fs/promises';
import { loadKnowledgeMap, renderKnowledgeMapMarkdown } from '../src/local/knowledge-map.mjs';

export const KNOWLEDGE_DOC_PATH = new URL('../docs/question-bank/TSA_KNOWLEDGE_MAP.md', import.meta.url);

if (import.meta.url === `file://${process.argv[1]}`) {
  const expected = renderKnowledgeMapMarkdown(loadKnowledgeMap());
  if (process.argv.includes('--check')) {
    const current = await readFile(KNOWLEDGE_DOC_PATH, 'utf8').catch(() => '');
    if (current !== expected) { console.error('TSA_KNOWLEDGE_MAP.md is out of date: run npm run knowledge:doc'); process.exitCode = 1; }
  } else {
    await writeFile(KNOWLEDGE_DOC_PATH, expected);
    console.log('Wrote docs/question-bank/TSA_KNOWLEDGE_MAP.md');
  }
}
