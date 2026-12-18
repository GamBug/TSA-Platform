import { z } from "zod";
import { ReleasedReviewItemV4Schema } from "./released-review-v4.ts";
import { SimulationResultViewV3Object, validateSimulationResult, validateSimulationReviewItems } from "./released-review-v3.ts";
import { SimulationReuseModeV6Schema, validateSimulationModes } from "./student-v6.ts";

/** The v5 full-test result, also for pre-made full tests: the same section totals under practice-binary-v3. */
export const SimulationResultViewV6Schema = z.object({
  ...SimulationResultViewV3Object.shape,
  reuseMode: SimulationReuseModeV6Schema,
  policyVersion: z.literal("practice-binary-v3"),
}).strict().superRefine((result, context) => {
  validateSimulationModes(result, context);
  // The shared rule checks the section totals; the mode pair was checked above.
  validateSimulationResult({ ...result, formMode: "PERSONALIZED_PRACTICE", reuseMode: "NEW_ONLY" }, context);
});

export const AuthorizedReleasedReviewV6Schema = SimulationResultViewV6Schema.safeExtend({
  items: z.array(ReleasedReviewItemV4Schema),
}).strict().superRefine(validateSimulationReviewItems);

export type SimulationResultViewV6 = z.infer<typeof SimulationResultViewV6Schema>;
