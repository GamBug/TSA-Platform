# AI studio: thinking-demand rules

Read after WRITER.md. Questions must be harder to **think through**, never harder by knowledge outside the 2018
upper-secondary curriculum (chương trình GDPT 2018). The platform checks part of these rules itself (the thinking lint,
below) and sends the batch back once per problem; the reviewer audits paragraph structure; two difficulty raters decide
whether a HARD question really is one. A question rated below its slot comes back once with "raise the reasoning demand".

## Reading passage

**Blueprint.** "This batch" assigns one blueprint per passage (the least used ones first). Build the argument on it and
tag every question of the passage `blueprint-<name>`:

| Name | Shape of the argument |
|---|---|
| `delayed-thesis` | Facts and cases first; the author's thesis appears only in the second half, never in the first paragraph |
| `problem-solutions` | A problem, two or three competing solutions, an evaluated trade-off; the preferred one is argued, not announced |
| `two-viewpoints` | Two viewpoints presented fairly; the author's side is implied by word choice and by which objections get answered |
| `revised-explanation` | A phenomenon, the usual explanation, evidence that does not fit, a revised explanation |
| `limited-finding` | A finding, then a limitation (sample, method, context) that changes how far the conclusion reaches |
| `implied-comparison` | Two cases compared point by point; the main idea is the comparison's lesson, never stated in one sentence |

**Paragraph structure** (the five structures taught at school):

- diễn dịch (main idea first, then support): **at most 2** paragraphs;
- quy nạp (support first, main idea last): **at least 2** paragraphs;
- song hành (parallel points, no single topic sentence) or móc xích (each sentence picks up the last one's idea):
  **at least 1** paragraph; tổng-phân-hợp is allowed;
- at most 2 paragraphs open with an enumerating signpost ("Thứ nhất", "Về …", "Điểm khác biệt cốt lõi …").

**Material for thinking.** Each passage contains one concession (nhượng bộ: the author grants a point to the other
side), one unstated assumption the argument needs, and one piece of evidence that only partly supports its claim.

**Length.** A 10-question passage has 800-1,000 words.

## Reading questions (10 per passage)

Tag each question with its skill: `skill-main-idea` 1, `skill-detail` at most 2, `skill-inference` at least 2,
`skill-evaluation` at least 2, `skill-structure` 1, `skill-author-view` 1, `skill-vocabulary` 1, one free.

- **Stems do not point the way.** At most 2 stems of a passage name a paragraph ("Theo đoạn 3 …", "Trong đoạn cuối
  …"), and never a MEDIUM or HARD question. Quote the phrase instead, or ask about the whole text.
- **HARD needs two places.** A HARD question can only be answered by combining at least two separate places of the
  text, and its explanation names both paragraphs ("đoạn 2 … đoạn 5").
- **HARD archetypes:** implied main idea; unstated assumption; what would weaken or strengthen the argument; apply the
  passage's principle to a new case; the role of a sentence in the argument; identify a paragraph's structure; match
  claims to their evidence (drag-and-drop, `MATCHING`).
- **Distractors of a HARD question** include one statement that is true in the passage but does not answer the stem,
  one over-generalisation and one reversed relation (cause and effect, condition and result).
- A question answerable by matching the stem against one sentence is EASY, whatever its label.

## Math and Science

Difficulty comes from reasoning, never from tools outside the curriculum.

- **Math HARD archetypes:** an intermediate quantity that is not asked for; two chapters combined (for example
  probability and sequences, or geometry and optimisation); modelling a real situation; is the data sufficient; find the
  first wrong step in a given solution; conditions on a parameter.
- **Science HARD archetypes:** design or criticise an experiment (the control variable); choose the hypothesis
  consistent with two data sets; predict under a changed condition; state the limit of an extrapolation.
- A HARD question still has exactly one defensible answer: solve it twice by different routes.

## What the platform checks (thinking lint)

| Code | Rule |
|---|---|
| `STEM_CITES_PARAGRAPH` | At most 2 stems of a passage name a paragraph; none of them MEDIUM or HARD |
| `SKILL_MIX` | Reading: every question has one skill tag; a passage of 8 or more questions follows the skill counts above |
| `HARD_SINGLE_SPAN` | Reading: a HARD question's explanation names at least two different paragraphs |
| `PASSAGE_LENGTH` | Reading: a passage with 8 or more questions has 800-1,000 words |

The thresholds are constants in [thinking-lint.mjs](../../../src/local/admin/thinking-lint.mjs). A transcription keeps
its source and is not linted.
