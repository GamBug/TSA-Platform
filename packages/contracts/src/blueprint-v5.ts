import { z } from "zod";
import { BlueprintConfigSchema, validateBlueprintStructure } from "./index.ts";
import { InteractionTypeV4Schema } from "./blueprint-v4.ts";
import { validateSimulationSchedule } from "./blueprint-v3.ts";

/**
 * The mixed full simulation (ADR-009): the fixed 40/20/40 chess-clock schedule of blueprint/3 with all six interaction
 * types, scored by practice-binary-v3 (each question 0 or 1 by the rule of its type).
 */
export const BlueprintConfigV5Schema = z.object({
  ...BlueprintConfigSchema.shape,
  schemaVersion: z.literal("blueprint/5"),
  profileKind: z.literal("FULL_SIMULATION"),
  allowedTypes: z.array(InteractionTypeV4Schema).min(1).max(6),
  scoringPolicy: z.literal("practice-binary-v3"),
}).strict().superRefine((blueprint, context) =>
  validateBlueprintStructure({ ...blueprint, profileKind: "INDEPENDENT_PRACTICE" }, context))
  .superRefine((blueprint, context) => {
    validateSimulationSchedule(blueprint, context);
    if (new Set(blueprint.allowedTypes).size !== blueprint.allowedTypes.length) {
      context.addIssue({ code: "custom", path: ["allowedTypes"], message: "Allowed interaction types must be unique" });
    }
  });

export type BlueprintConfigV5 = z.infer<typeof BlueprintConfigV5Schema>;
