import { pollConversations } from "@/server/workspace/conversations";
import { workspaceApi } from "@/server/workspace/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const preferredRegion = "iad1";

export async function GET(request: Request) {
  return workspaceApi(request, { admin: true }, principal => {
    const params = new URL(request.url).searchParams;
    return pollConversations(principal, params.get("cursor"), true, params.get("userId") ?? undefined);
  });
}
