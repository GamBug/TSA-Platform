import { z } from "zod";
import { SectionSchema } from "./index.ts";

const CanonicalUuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const Instant = z.string().refine((value) => /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && !Number.isNaN(Date.parse(value)));

/** A card of the student home: one section, or the full test (ADR-017). */
export const PaperScopeV1Schema = z.enum(["MATH", "READING", "SCIENCE", "FULL"]);

export const PaperCatalogQueryV1Schema = z.object({ scope: PaperScopeV1Schema }).strict();

/** One published section of an original paper. A substitute is a question written to fill a gap of the paper. */
export const PaperOfferingV1Schema = z.object({
  offeringId: CanonicalUuid,
  name: z.string().trim().min(3).max(200),
  source: z.string().trim().min(3).max(500),
  section: SectionSchema,
  questionCount: z.number().int().min(1).max(40),
  durationSeconds: z.number().int().min(60).max(10_800),
  substituteCount: z.number().int().nonnegative(),
  attemptCount: z.number().int().nonnegative(),
}).strict().superRefine((offering, context) => {
  if (offering.substituteCount > offering.questionCount) {
    context.addIssue({ code: "custom", path: ["substituteCount"], message: "Substitutes cannot outnumber the questions" });
  }
});

/** A pre-made full test the owner put together by hand: a name and one paper per section (ADR-019). */
export const HandPickedFullTestV1Schema = z.object({
  fullTestId: CanonicalUuid,
  name: z.string().trim().min(3).max(200),
  papers: z.object({
    MATH: z.string().trim().min(3).max(200),
    READING: z.string().trim().min(3).max(200),
    SCIENCE: z.string().trim().min(3).max(200),
  }).strict(),
  substituteCount: z.number().int().min(0).max(100),
  attemptCount: z.number().int().nonnegative(),
}).strict();

/** The pre-made full tests a student can choose from. */
export const PaperFullTestV1Schema = z.object({
  available: z.boolean(),
  questionCount: z.literal(100),
  durationSeconds: z.literal(9_000),
  attemptCount: z.number().int().nonnegative(),
  tests: z.array(HandPickedFullTestV1Schema).max(100),
}).strict().superRefine((full, context) => {
  if (full.available !== (full.tests.length > 0)) {
    context.addIssue({ code: "custom", path: ["available"], message: "The full test is available when a hand-picked one is open" });
  }
});

export const PaperCatalogV1Schema = z.object({
  scope: PaperScopeV1Schema,
  items: z.array(PaperOfferingV1Schema).max(100),
  full: PaperFullTestV1Schema.nullable(),
}).strict().superRefine((catalog, context) => {
  if ((catalog.scope === "FULL") !== (catalog.full !== null)
      || (catalog.scope === "FULL" && catalog.items.length > 0)
      || catalog.items.some((item) => item.section !== catalog.scope)) {
    context.addIssue({ code: "custom", message: "A section lists its papers; the full-test card lists its hand-picked full tests" });
  }
});

/**
 * An offering of a section paper, or a hand-picked full test. `full` named the full test the server combined at random;
 * that one is retired and answers 410 `FORM_UNAVAILABLE`.
 */
export const PaperPathParamsV1Schema = z.object({ offeringId: z.union([CanonicalUuid, z.literal("full")]) }).strict();

export const PaperAttemptRequestV1Schema = z.object({ scope: PaperScopeV1Schema }).strict();

export const PaperCreationReceiptV1Schema = z.object({
  attemptId: CanonicalUuid,
  formId: CanonicalUuid,
  state: z.literal("CREATED"),
  scope: PaperScopeV1Schema,
  formMode: z.literal("PUBLISHED_FIXED"),
  reuseMode: z.literal("FIXED_AS_PUBLISHED"),
  reusePolicyVersion: z.literal("reuse/1"),
  startBefore: Instant,
}).strict();

export type PaperCatalogV1 = z.infer<typeof PaperCatalogV1Schema>;
export type PaperCreationReceiptV1 = z.infer<typeof PaperCreationReceiptV1Schema>;
