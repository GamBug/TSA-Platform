---
phase: 4
title: "Phase 4: Thinking-demand quality"
status: todo
priority: P1
effort: "6h agent"
dependencies: [2, 3]
---

# Phase 4: Thinking-demand quality

When: Monday 14:00-20:00. Backlog card AI-104.
Agent recommendation: implementer Claude Code (Fable 5.2, high effort) because this phase is mostly instruction design
in Vietnamese exam terms plus small deterministic checks; fallback Codex at high effort. Proposed reviewer: the owner,
by reading two real batches.

## Overview

Questions become harder to think through without leaving upper-secondary knowledge. The writer receives a design for the
passage and for each question, a deterministic check refuses the patterns that make questions easy, the reviewer audits
paragraph structure, and the difficulty raters decide whether a "HARD" question really is one.

## What makes today's output easy (evidence)

| Cause | Evidence | Fix in this phase |
|---|---|---|
| Passages are a chain of topic-sentence-first paragraphs | Both AI Reading passages: most paragraphs open with their main idea or a signpost ("Về chiến lược…", "Điểm khác biệt cốt lõi…"); one passage is a plain chronology | A passage blueprint and a paragraph-structure quota, audited by the reviewer |
| The stem tells the student where to look | 8 of 10 stems in batch `GPT-READING-261125-B` name the paragraph | Lint: at most 2 such stems per passage, none on MEDIUM or HARD questions |
| Recall dominates | 6 of 10 questions in that batch are DETAIL | Skill mix per passage, enforced by lint |
| HARD is never produced or verified | 0 HARD of 17; only "label is plausible" is reviewed | Level slots from the plan, rated by two raters, "make it harder" fix round |
| Weak writer models | Writers were Haiku and a medium Gemini model | Default writer is the strongest available model at high effort |
| The writer imitates average examples | `selectBankExamples` ignores level | Examples chosen to match the HARD slots; one curated hard exemplar per section |

## Design rules (new file `docs/guides/ai-studio/THINKING_DEMAND.md`, loaded by `writerPrompt` after WRITER.md)

**Reading passage.** The platform assigns one blueprint per passage, rotating toward the least used: delayed thesis;
problem, competing solutions, evaluated trade-off; two viewpoints with the author's side implied; phenomenon, evidence,
revised explanation; a finding whose limitation changes the conclusion; comparison with an implied main idea. Paragraphs
use the five structures taught at school (diễn dịch, quy nạp, tổng-phân-hợp, song hành, móc xích): at most 2 diễn dịch
paragraphs per passage, at least 2 quy nạp, at least 1 song hành or móc xích. No more than 2 paragraphs open with an
enumerating signpost. Each passage contains one concession, one unstated assumption and one piece of evidence that only
partly supports its claim, so that inference and evaluation questions have material. The blueprint is recorded in the
question tags (`passage-blueprint:<name>`).

**Reading questions (10 per passage).** MAIN_IDEA 1, DETAIL at most 2, INFERENCE 2, EVALUATION 2, STRUCTURE 1,
AUTHOR_VIEW 1, VOCABULARY 1, one free. A HARD question needs at least two separate places in the text, and its
explanation names both. HARD archetypes: implied main idea; unstated assumption; what would weaken or strengthen the
argument; apply the passage's principle to a new case; role of a sentence in the argument; identify the paragraph
structure; match claims to their evidence (drag-and-drop). Distractors of a HARD question include one statement that is
true in the passage but does not answer, one over-generalisation and one reversed relation.

**Math and Science.** Difficulty comes from reasoning, never from tools outside the 2018 upper-secondary curriculum.
HARD archetypes: an intermediate quantity that is not asked for; two chapters combined; modelling a real situation;
is the data sufficient; find the first wrong step in a given solution; conditions on a parameter. Science: design or
criticise an experiment (control variable), choose the hypothesis consistent with two data sets, predict under a changed
condition, state the limit of an extrapolation.

## Related code files

- Create `docs/guides/ai-studio/THINKING_DEMAND.md`; modify `docs/guides/ai-studio/WRITER.md` (priority list, the level
  slots replace "4:3:3 per batch", pointer to the new file) and `docs/guides/ai-studio/REVIEWER.md` (paragraph audit:
  for each paragraph say where its main idea sits, FIX when more than 2 are first-sentence; "answerable by matching the
  stem against one sentence means M1 whatever the label"; the level itself is left to the raters).
- Create `src/local/admin/thinking-lint.mjs` (pure) with problem codes `STEM_CITES_PARAGRAPH`, `SKILL_MIX`,
  `HARD_SINGLE_SPAN`, `PASSAGE_LENGTH` (800-1,000 words for a 10-question passage); modify `ai-studio.mjs` to run it
  after `localProblems` for new questions only (a transcription keeps its source).
- Modify `src/local/admin/ai-studio.mjs`: assign the passage blueprint in "This batch"; after the reviewer passes a
  batch, run the two raters (phase 2) on its questions; a question rated below its slot gets one FIX round ("raise the
  reasoning demand", with the rubric features to change); after that the question keeps the rated level, the batch's
  `difficulty` fields are set to the rated levels before import, and the plan check counts rated levels.
- Modify `src/local/admin/bank-examples.mjs`: prefer examples whose effective level matches the plan's HARD slots.
- Modify `src/local/admin/ai-studio.mjs` `defaults()` and `AiStudio.tsx`: default writer model is the strongest of the
  chosen provider at high effort; a one-line hint next to the model picker states the measured effect.
- Create `docs/question-bank/examples/valid/reading-passage-inductive.json` (an original exemplar that passes
  `questions:validate` and the lint); add it to `EXAMPLE_FILES`.
- Create `tests/ai/thinking-lint.test.mjs` (picked up by `test:offline`); extend `tests/integration/local/ai-studio.test.mjs`.

The SUBJECT files and `INSTRUCTIONS_*.txt` of the ChatGPT Projects are not changed: the studio's own files take
priority over them, and the docs checker tracks those files.

## Implementation steps

1. Write `THINKING_DEMAND.md` and update the writer and reviewer instructions.
2. Tests first for the lint, using the two stored AI Reading batches as the "must fail" shape (rebuilt as small
   fixtures without corpus text) and a hand-made passing set; then implement it and wire it into the FIX loop.
3. Add the blueprint assignment and the rater step with the "harder" fix round; extend the studio test with fake
   agents: a HARD slot rated MEDIUM triggers one fix round, then is relabelled and re-counted.
4. Change the example selection and the writer defaults; write the exemplar.
5. Run four real batches on a `cp -a` copy with gap fill on: Reading 2, Math 1, Science 1. Record for each: fix rounds,
   reviewer verdicts, rated levels against slots, lint results, minutes.
6. Read the two Reading passages with the owner. If paragraph structure still fails the audit, tighten the instruction
   once and rerun one batch.

## Todo

- [ ] Design rules, writer and reviewer instructions
- [ ] Lint with offline tests, wired into the studio
- [ ] Blueprint assignment and rater step with the "harder" round
- [ ] Level-aware examples, writer defaults, exemplar
- [ ] Four real batches on a copy, results recorded in `plans/reports/`

## Success criteria

- `node --test tests/ai/thinking-lint.test.mjs`, `npm run test:admin`, `npm run questions:validate` on the exemplar,
  `npm run verify` and `npm run verify:student` pass.
- In each real Reading batch: at most 2 stems name a paragraph and none of them is MEDIUM or HARD; at least 3 of 10
  questions are rated HARD by the ensemble; the reviewer's paragraph audit finds at most 2 first-sentence paragraphs;
  DETAIL is at most 2.
- The owner reads both passages and confirms the main idea is no longer found by reading first sentences.

## Risks

- Harder questions fail review more often: the plan caps HARD per batch, and a dropped question returns to the deficit.
- A rule is too strict and every batch needs three fix rounds: the lint thresholds are constants in one file; relax the
  one that causes the loop and record the change.
- Hard questions with two defensible answers: the reviewer's blind solve stays the gate; nothing in this phase weakens it.
