# Phase 3: Handbook knowledge map (CONTENT-109)

1. agy reads the page-marked OCR text of the handbook (kept outside Git) and returns a JSON map: fixed topic codes per section,
   subtopics, skills, page ranges, summaries in our own words.
2. Validate the JSON in code (`src/local/admin/knowledge-map.mjs`): codes unique and well-formed, every section and fixed topic
   present, no long verbatim runs from the book.
3. Commit `data/knowledge/tsa-knowledge-map.json` and `docs/question-bank/TSA_KNOWLEDGE_MAP.md` (generated from the JSON).
4. AI studio: the writer prompt names the batch's topic targets (from coverage gaps) and the matching knowledge notes; each new
   question carries a topic and subtopic code; adapted book examples must change their figures.
