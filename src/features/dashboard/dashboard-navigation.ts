export const dashboardSections = [
  { id: "jornada", label: "Biblioteca" },
  { id: "avanco", label: "Meu avanço" },
  { id: "atividades", label: "Minhas atividades" },
  { id: "aula-ao-vivo", label: "Minha aula ao vivo" },
  { id: "contato", label: "Professor" },
] as const;

export type DashboardSection = typeof dashboardSections[number]["id"];

export function isDashboardSection(value: string): value is DashboardSection {
  return dashboardSections.some(section => section.id === value);
}

export function dashboardAfterLogin(destination?: string | string[]) {
  if (typeof destination !== "string") return "/dashboard";
  const section = destination.replace(/^\/dashboard#/, "");
  return isDashboardSection(section) ? `/dashboard#${section}` : "/dashboard";
}
