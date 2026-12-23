import { BOOKING_API_BASE_URL } from "@/lib/config";
import { AuthApiError, forgetSession } from "@/lib/auth-api";
import { BOOKING_REPLY_ERROR, isApiRecord } from "@/lib/api-response";
import { isExpression, type Expression } from "@/lib/expressions";
import { readPainting, readPaintings, type IdiomPainting, type KeptPainting } from "@/lib/idiom-painting";

export type StudentExpressions = {
  expression: Expression | null;
  /** Their own painting of it, once they have kept one. */
  painting: IdiomPainting | null;
  canPick: boolean;
  hasPublished: boolean;
  shuffleLabels: string[];
};

/** A student's own expressions: read, or changed where there is a `body`. `trouble` is what to say when it can't be, unless the Worker says why. */
async function ask(token: string, path: string, body?: object, trouble?: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${BOOKING_API_BASE_URL}/me/expressions${path}`, {
      method: body ? "POST" : "GET",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      // On a connection that has died they are told, and can try again.
      ...(trouble ? { signal: AbortSignal.timeout?.(30_000) } : {}),
    });
  } catch {
    throw new Error(trouble ?? "We couldn’t reach your expressions. Please try again.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.status === 401) forgetSession(token);
  if (!response.ok) throw new AuthApiError(isApiRecord(data) && typeof data.error === "string" ? data.error : trouble ?? "Your expressions couldn’t be loaded.", response.status);
  return data;
}

export async function fetchStudentExpressions(token: string, requestId?: string): Promise<StudentExpressions> {
  const data = await ask(token, requestId ? "/pick" : "", requestId ? { requestId } : undefined);
  if (!isApiRecord(data) || !(data.expression === null || (isExpression(data.expression) && data.expression.published === 1)) ||
      typeof data.canPick !== "boolean" || typeof data.hasPublished !== "boolean" ||
      !Array.isArray(data.shuffleLabels) || data.shuffleLabels.length > 8 ||
      !data.shuffleLabels.every((label: unknown) => typeof label === "string" && label.length > 0 && label.length <= 240)) {
    throw new AuthApiError(BOOKING_REPLY_ERROR, 502);
  }
  return { ...(data as StudentExpressions), painting: readPainting(data.painting) };
}

/**
 * Where a reading's expressions come from: the collection as it stands (the
 * last one painted, whether another can be, and unseen phrases for the wax),
 * and a pick saved under `requestId`, so asking again with the same request
 * returns the same expression. Their own paintings of them are kept there too.
 */
export type ExpressionSource = {
  load(): Promise<StudentExpressions>;
  pick(requestId: string): Promise<StudentExpressions>;
  /** Their painting of one expression, in place of any they kept before. Null takes that one down. */
  keep(id: string, painting: IdiomPainting | null): Promise<void>;
  /** All they have kept, newest first. */
  paintings(): Promise<KeptPainting[]>;
};

/** A student's own: the Worker picks and saves each one. */
export function workerExpressions(token: string): ExpressionSource {
  return {
    load: () => fetchStudentExpressions(token),
    pick: (requestId) => fetchStudentExpressions(token, requestId),
    keep: async (id, painting) => {
      const data = await ask(token, `/${encodeURIComponent(id)}/painting`, { painting }, `Your painting couldn’t be ${painting ? "kept" : "taken down"}.`);
      if (!isApiRecord(data) || !readPainting(data.painting) !== !painting) throw new AuthApiError(BOOKING_REPLY_ERROR, 502);
    },
    paintings: async () => {
      const data = await ask(token, "/paintings");
      return readPaintings(isApiRecord(data) ? data.paintings : null);
    },
  };
}
