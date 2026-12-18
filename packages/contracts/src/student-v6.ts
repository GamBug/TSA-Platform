import { z } from "zod";
import { AttemptStateSchema, FormModeSchema } from "./index.ts";
import { parseResponseV3 } from "./question-v3.ts";
import { AnswerAckV4Schema, StudentSlotV4Schema } from "./student-v4.ts";
import { SimulationAttemptViewV3Object, validateSimulationView } from "./student-v3.ts";

const CanonicalUuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const Instant = z.string().refine((value) => /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && !Number.isNaN(Date.parse(value)));

/** A full test is either a random one assembled for its student or a pre-made one sealed from original papers (ADR-017). */
export const SimulationReuseModeV6Schema = z.enum(["NEW_ONLY", "FIXED_AS_PUBLISHED"]);

/** The two pairs a full test can have; any other pairing is rejected. */
export function validateSimulationModes(value: { formMode: string; reuseMode: string }, context: z.RefinementCtx): void {
  const random = value.formMode === "PERSONALIZED_PRACTICE" && value.reuseMode === "NEW_ONLY";
  const premade = value.formMode === "PUBLISHED_FIXED" && value.reuseMode === "FIXED_AS_PUBLISHED";
  if (!random && !premade) {
    context.addIssue({ code: "custom", path: ["reuseMode"], message: "A full test is random NEW_ONLY practice or a pre-made fixed paper" });
  }
}

/** The mixed full simulation view of v5, also for pre-made full tests. */
export const SimulationAttemptViewV6Schema = z.object({
  ...SimulationAttemptViewV3Object.shape,
  formMode: FormModeSchema,
  reuseMode: SimulationReuseModeV6Schema,
  slots: z.array(StudentSlotV4Schema),
  answers: z.array(AnswerAckV4Schema),
}).strict().superRefine((view, context) => {
  validateSimulationModes(view, context);
  validateSimulationView(view, context, parseResponseV3);
});

export const SimulationAttemptHistoryItemV6Schema = z.object({
  attemptId: CanonicalUuid,
  formId: CanonicalUuid,
  profileKind: z.literal("FULL_SIMULATION"),
  formMode: FormModeSchema,
  reuseMode: SimulationReuseModeV6Schema,
  state: AttemptStateSchema,
  startedAt: Instant.nullable(),
  closedAt: Instant.nullable(),
  score: z.object({ correctCount: z.number().int().nonnegative(), totalCount: z.literal(100),
    percentage: z.string().regex(/^(?:0|[1-9]\d?|100)\.\d{2}$/) }).strict().nullable(),
}).strict().superRefine((item, context) => {
  validateSimulationModes(item, context);
  if (item.score !== null && item.score.correctCount > 100) {
    context.addIssue({ code: "custom", path: ["score"], message: "A full test score cannot exceed its total" });
  }
});

export const SimulationAttemptHistoryPageV6Schema = z.object({
  items: z.array(SimulationAttemptHistoryItemV6Schema),
  nextCursor: z.string().min(1).nullable(),
}).strict();

export type SimulationAttemptViewV6 = z.infer<typeof SimulationAttemptViewV6Schema>;
export type SimulationAttemptHistoryPageV6 = z.infer<typeof SimulationAttemptHistoryPageV6Schema>;
