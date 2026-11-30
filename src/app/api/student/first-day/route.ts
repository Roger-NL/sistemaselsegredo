import { getFirstDayAccountReading, saveFirstDayAccountReading } from "@/server/first-day/reading";
import { readJsonObject } from "@/server/http/request";
import { workspaceApi } from "@/server/workspace/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const preferredRegion = "iad1";

export function GET(request: Request) {
  return workspaceApi(request, {}, principal => getFirstDayAccountReading(principal.uid));
}

export function PUT(request: Request) {
  return workspaceApi(request, { write: true }, async principal =>
    saveFirstDayAccountReading(principal, await readJsonObject(request, 38_000)));
}
