import { studentRouteRegistryV5, releasedReviewRouteRegistryV5 } from "./routes-v5.ts";
import { AuthorizedReleasedReviewV6Schema } from "./released-review-v6.ts";
import { SimulationAttemptHistoryPageV6Schema, SimulationAttemptViewV6Schema } from "./student-v6.ts";
import { PaperAttemptRequestV1Schema, PaperCatalogQueryV1Schema, PaperCatalogV1Schema, PaperCreationReceiptV1Schema,
  PaperPathParamsV1Schema } from "./paper-v1.ts";

const base = Object.fromEntries(Object.entries(studentRouteRegistryV5).map(([operation, definition]) => [operation,
  { ...definition, path: definition.path.replace("/api/v5/", "/api/v6/") },
])) as { [Key in keyof typeof studentRouteRegistryV5]: Omit<typeof studentRouteRegistryV5[Key], "path"> & { path: string } };

/**
 * Pre-made tests from original papers (ADR-017), additive: the paper list, a paper attempt, and the v5 full-test views
 * that also accept a pre-made full test. Commands keep their v5 bodies; the frozen v3/v5 registries do not change.
 */
export const studentRouteRegistryV6 = {
  ...base,
  getAttempt: { ...base.getAttempt,
    responses: { ...base.getAttempt.responses,
      200: { ...base.getAttempt.responses[200], schema: SimulationAttemptViewV6Schema },
    },
  },
  attemptHistory: { ...base.attemptHistory,
    responses: { ...base.attemptHistory.responses,
      200: { ...base.attemptHistory.responses[200], schema: SimulationAttemptHistoryPageV6Schema },
    },
  },
  listPapers: {
    method: "GET",
    path: "/api/v6/papers",
    summary: "List the published pre-made papers of a card",
    query: PaperCatalogQueryV1Schema,
    responses: {
      200: { contentType: "application/json", schema: PaperCatalogV1Schema, description: "Published papers" },
      401: base.catalog.responses[401],
      403: base.catalog.responses[403],
      422: base.catalog.responses[422],
      503: base.catalog.responses[503],
    },
  },
  createPaperAttempt: {
    method: "POST",
    path: "/api/v6/papers/{offeringId}/attempts",
    summary: "Start a pre-made paper, or the pre-made full test",
    params: PaperPathParamsV1Schema,
    headers: base.createAttempt.headers,
    body: PaperAttemptRequestV1Schema,
    responses: {
      ...base.createAttempt.responses,
      201: { ...base.createAttempt.responses[201], schema: PaperCreationReceiptV1Schema },
    },
  },
} as const;

export const releasedReviewRouteRegistryV6 = {
  releasedResult: { ...releasedReviewRouteRegistryV5.releasedResult,
    path: "/api/v6/attempts/{id}/result",
    responses: { ...releasedReviewRouteRegistryV5.releasedResult.responses,
      200: { ...releasedReviewRouteRegistryV5.releasedResult.responses[200], schema: AuthorizedReleasedReviewV6Schema },
    },
  },
};
