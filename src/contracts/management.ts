import type { LiveClassBooking } from "./live-class";
import type { AccountRole, AccountStatus, TeacherConversation } from "./workspace";
export const STATUS_LABELS = { active: "Ativo", pending: "Pendente", rejected: "Reprovado", suspended: "Suspenso" } as const;
export type UserStatus = AccountStatus;
export type UserRole = AccountRole;
export type AdminFirstDayReading = {
  started: boolean; startedAt: string | null; currentFolio: number | null;
  maxCompletedFolios: number; maxPercent: number; finished: boolean; finishedAt: string | null;
  lastActivityAt: string | null; lastActivity: string | null; activeSeconds: number | null; elapsedSeconds: number | null;
};
export type AdminUser = {
  id: string; name: string; email: string; role: UserRole; status: UserStatus;
  editVersion?: string;
  createdAt: string | null; lastLoginAt: string | null; progress: number;
  testMode?: boolean;
  demoPercent: number; studyCompleted: number; studyTotal: number;
  loginResetAt: string | null; notes: string;
  conversation: { part: number; completed: boolean } | null;
  firstDay?: AdminFirstDayReading;
  lastLearningAt: string | null; canBookLiveClass: boolean; liveClass: LiveClassBooking | null;
};
export type Activity = { id: string; userId: string; name: string; description: string; actorName: string; at: string };
export type AdminState = { users: AdminUser[]; activity: Activity[]; conversations: TeacherConversation[]; currentAccount: { id: string; name: string; email: string }; updatedAt: string };
export type UserDraft = Pick<AdminUser, "name" | "email" | "role" | "notes">;
export type UserOperation = "approve" | "reject" | "suspend" | "activate" | "reset-login" | "reset-progress";
export type AdminAction = { type: "create"; draft: UserDraft } | { type: "edit"; userId: string; draft: UserDraft; expectedVersion?: string } | { type: UserOperation; userId: string; reason?: string };
export type ManagementMutationResult = { message: string; resetLink?: string };
