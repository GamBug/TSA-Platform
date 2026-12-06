import { z } from "zod";
import { ReleasedReviewItemV4Schema } from "./released-review-v4.ts";
import { SimulationResultViewV3Object, validateSimulationResult, validateSimulationReviewItems } from "./released-review-v3.ts";

/** The mixed full simulation result: v3 simulation totals under practice-binary-v3. */
export const SimulationResultViewV5Schema = z.object({
  ...SimulationResultViewV3Object.shape,
  policyVersion: z.literal("practice-binary-v3"),
}).strict().superRefine(validateSimulationResult);

export const AuthorizedReleasedReviewV5Schema = SimulationResultViewV5Schema.safeExtend({
  items: z.array(ReleasedReviewItemV4Schema),
}).strict().superRefine(validateSimulationReviewItems);

export type SimulationResultViewV5 = z.infer<typeof SimulationResultViewV5Schema>;
