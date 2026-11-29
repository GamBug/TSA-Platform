import { z } from "zod";
import { parseResponseV3 } from "./question-v3.ts";
import { AnswerAckV4Schema, StudentSlotV4Schema } from "./student-v4.ts";
import { SimulationAttemptViewV3Object, validateSimulationView } from "./student-v3.ts";

/** The mixed full simulation view: the v3 simulation view with slots and answers of all six interaction types. */
export const SimulationAttemptViewV5Schema = z.object({
  ...SimulationAttemptViewV3Object.shape,
  slots: z.array(StudentSlotV4Schema),
  answers: z.array(AnswerAckV4Schema),
}).strict().superRefine((view, context) => validateSimulationView(view, context, parseResponseV3));

export type SimulationAttemptViewV5 = z.infer<typeof SimulationAttemptViewV5Schema>;
