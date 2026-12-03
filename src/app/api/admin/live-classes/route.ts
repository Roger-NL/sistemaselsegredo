import { workspaceApi } from "@/server/workspace/http";
import { decideLiveClass, getAdminLiveClassAvailability, getAdminLiveClassRequestTime, listLiveClasses } from "@/server/live-class/service";
import { readJsonObject } from "@/server/http/request";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const preferredRegion = "iad1";
export async function GET(request: Request) {
  return workspaceApi(request, { admin: true }, () => {
    const { searchParams } = new URL(request.url);
    const bookingId = searchParams.get("bookingId");
    if (bookingId !== null) return getAdminLiveClassRequestTime(bookingId, Number(searchParams.get("revision")));
    return searchParams.has("month") ? getAdminLiveClassAvailability(searchParams.get("month")) : listLiveClasses();
  });
}
export async function POST(request: Request) {
  return workspaceApi(request, { admin: true, write: true }, async principal => decideLiveClass(principal, await readJsonObject(request, 8_000)));
}
