import { mapContoraStatus } from "./service";
import type { FiscalStatus } from "./types";

const rank: Record<FiscalStatus, number> = { draft: 0, queued: 1, processing: 2, unknown: 2, technical_error: 2, rejected: 3, authorized: 4, cancellation_requested: 5, cancelled: 6, replaced: 7 };

export function reconcileWebhookStatus(current: FiscalStatus, eventName: string, data: unknown) {
  if (eventName === "document.cancellation_rejected") return { apply: true, status: "authorized" as FiscalStatus };
  const status = mapContoraStatus(data);
  return { apply: rank[status] >= rank[current], status };
}
