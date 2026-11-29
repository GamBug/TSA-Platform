import { studentRouteRegistryV3, releasedReviewRouteRegistryV3 } from "./routes-v3.ts";
import { AnswerAckV4Schema, AnswerSubmissionRequestV4Schema } from "./student-v4.ts";
import { SimulationAttemptViewV5Schema } from "./student-v5.ts";
import { AuthorizedReleasedReviewV5Schema } from "./released-review-v5.ts";

const base = Object.fromEntries(Object.entries(studentRouteRegistryV3).map(([operation, definition]) => [operation,
  { ...definition, path: definition.path.replace("/api/v3/", "/api/v5/") },
])) as { [Key in keyof typeof studentRouteRegistryV3]: Omit<typeof studentRouteRegistryV3[Key], "path"> & { path: string } };

/** Additive mixed full-simulation routes (ADR-009); the v3 simulation registry stays frozen. */
export const studentRouteRegistryV5 = {
  ...base,
  getAttempt: { ...base.getAttempt,
    responses: { ...base.getAttempt.responses,
      200: { ...base.getAttempt.responses[200], schema: SimulationAttemptViewV5Schema },
    },
  },
  saveAnswer: { ...base.saveAnswer,
    body: AnswerSubmissionRequestV4Schema,
    responses: { ...base.saveAnswer.responses,
      200: { ...base.saveAnswer.responses[200], schema: AnswerAckV4Schema },
    },
  },
} as const;

export const releasedReviewRouteRegistryV5 = {
  releasedResult: { ...releasedReviewRouteRegistryV3.releasedResult,
    path: "/api/v5/attempts/{id}/result",
    responses: { ...releasedReviewRouteRegistryV3.releasedResult.responses,
      200: { ...releasedReviewRouteRegistryV3.releasedResult.responses[200], schema: AuthorizedReleasedReviewV5Schema },
    },
  },
};
