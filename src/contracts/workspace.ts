import type { LiveClassBooking } from "./live-class";

export type AccountStatus = "active" | "pending" | "rejected" | "suspended";
export type AccountRole = "student" | "manager";
export type WorkspaceAccount = { id: string; name: string; email: string; status: AccountStatus; role: AccountRole; canTest?: boolean };
export type LearningProgress = {
  testMode?: boolean;
  revision: number;
  saveVersion: number;
  demoSnapshot: string | null;
  studySnapshot: string | null;
  lessonSnapshot?: string | null;
  demoPercent: number;
  studyCompleted: number;
  studyTotal: number;
  updatedAt: string | null;
};
export type StudentActivity = { id: string; kind: string; title: string; at: string };
export type TeacherMessage = { id: string; authorId: string; authorName: string; role: "student" | "manager"; body: string; at: string };
export type TeacherConversation = {
  id: string; userId: string; userName: string; userEmail: string;
  subject: string; status: "open" | "answered" | "closed";
  createdAt: string; updatedAt: string; messages: TeacherMessage[]; unread?: number;
};
export type TeacherConversationFeed = { accountId: string; conversations: TeacherConversation[] };
export type TeacherConversationPoll = { accountId: string; cursor: string; conversations?: TeacherConversation[] };
export const conversationNeedsReply = (conversation: TeacherConversation) =>
  conversation.status === "open" && conversation.messages.at(-1)?.role === "student";
export type StudentWorkspace = { account: WorkspaceAccount; learning: LearningProgress; activities: StudentActivity[]; conversations: TeacherConversation[]; liveClass: LiveClassBooking | null };
export type SaveLearningInput = { revision: number; saveVersion: number; demoSnapshot?: string | null; studySnapshot?: string | null; lessonSnapshot?: string | null };

// All routes require a verified server session. Mutations require same-origin JSON
// and X-Workspace-Uid matching the verified account (prevents cross-tab login races).
// GET /api/student/workspace -> StudentWorkspace
// PUT /api/student/learning (SaveLearningInput) -> { learning: LearningProgress }
// POST /api/student/learning/import (revision 0 + saveVersion + explicit public journey) -> { learning: LearningProgress }; only empty accounts
// GET /api/student/conversations?cursor= -> TeacherConversationPoll
// POST /api/student/conversations { subject, body, requestId? } -> { conversation: TeacherConversation }
// POST /api/student/conversations/[id]/messages { body, requestId? } -> { conversation: TeacherConversation }
// PATCH /api/student/conversations/[id]/messages { through } -> { conversation: TeacherConversation }
// Errors: { error: string }; 401 unauthenticated, 403 inactive account,
// 409 learning reset in another session (reload GET before another write).
// 409 + code LEARNING_SAVE_CONFLICT: another save changed the editing base.
// Preserve the rejected draft; never attach a refreshed token to it automatically.
