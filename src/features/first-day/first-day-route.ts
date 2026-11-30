import { pages, type FirstDayPage } from "./content";
import { chapterOpeningAt, type ComicChapter } from "./first-day-progress";
import { coverCopy, dialogue, narration } from "./narration";
import { prologue, prologueOrder, type PrologueStep } from "./prologue";
import { getSequelSteps, type SequelPanel } from "./sequel-content";

type PageMoment = { count?: number; frame?: number; round?: 0 | 1; solved?: boolean };

export type FirstDayRouteState =
  | { kind: "cover"; position: number }
  | { kind: "ending"; position: number }
  | { kind: "tutorial"; position: number; tutorialStep: PrologueStep }
  | { kind: "opening"; position: number; chapter: ComicChapter }
  | ({ kind: "page"; position: number } & PageMoment);

export type FirstDayRouteEntry = {
  id: string;
  title: string;
  detail: string;
  label: string;
  folio?: number;
  state: FirstDayRouteState;
};

export type FirstDayRouteGroup = {
  id: string;
  title: string;
  part?: FirstDayPage["part"];
  entries: FirstDayRouteEntry[];
};

const finalPage = pages.at(-1);
const finalExerciseCount = finalPage && "edition" in finalPage && finalPage.kind === "Desafio"
  && !finalPage.closing && finalPage.exercises.every(exercise => exercise.scene)
  ? getSequelSteps(finalPage).length : 0;
export const firstDayTotalFolios = pages.length + Math.max(0, finalExerciseCount - 1);

export function firstDayFolio(position: number, count = 0) {
  return position === pages.length && finalExerciseCount > 0
    ? position + Math.min(count, finalExerciseCount - 1) : position;
}

type Moment = { label: string; detail: string; state: PageMoment };

function storyMoments(panels: readonly SequelPanel[], startCount = 0): Moment[] {
  let count = startCount;
  const moments: Moment[] = [];
  for (const [frame, panel] of panels.entries()) {
    const label = panels.length > 1 ? `Quadro ${frame + 1} de ${panels.length}` : "História";
    if (panel.activity) {
      moments.push({ label: `${label} · Montagem`, detail: panel.activity.instruction, state: { frame, count } });
      count++;
    }
    const detail = panel.line ? `${panel.line.speaker} · ${panel.line.pt}` : panel.art.image.alt;
    moments.push({ label: panel.activity ? `${label} · Fala completa` : label, detail, state: { frame, count } });
  }
  return moments;
}

function pageMoments(page: FirstDayPage): Moment[] {
  switch (page.kind) {
    case "História":
      return storyMoments(page.panels);
    case "Ação": {
      const reply = page.part === 1 ? dialogue[page.voice].text : page.reply.pt;
      return [
        { label: "Ação · Montagem", detail: page.caption, state: { count: 0 } },
        { label: page.part === 1 ? "Ação · Fala completa" : "Ação · Resposta", detail: reply, state: { count: page.words.length } },
      ];
    }
    case "Reação": {
      const detail = [page.reply.translation, page.tip?.title].filter(Boolean).join(" · ");
      return [{ label: page.kind, detail, state: {} }];
    }
    case "Tirinha": {
      const detail = page.panels.map(panel => typeof panel.line === "string" ? panel.line : panel.line.en).join(" · ");
      return [{ label: page.kind, detail, state: {} }];
    }
    case "Explicação": {
      const detail = page.part === 1 ? page.examples.map(example => example.tokens.map(token => token.line).join(" "))
        : page.examples.map(example => example.line.en);
      return [{ label: page.kind, detail: detail.join(" · "), state: {} }];
    }
    case "Desafio": {
      if ("edition" in page) {
        const moments: Moment[] = page.exercises.map((exercise, count) => ({
          label: `Desafio · Exercício ${count + 1} de ${page.exercises.length}`,
          detail: exercise.instruction,
          state: { count, frame: 0 },
        }));
        if (page.closing?.length) return moments.concat(storyMoments(page.closing, page.exercises.length));
        return [...moments, {
          label: "Desafio · Resultado", detail: page.confirmation, state: { count: page.exercises.length, frame: 0 },
        }];
      }
      if (page.part === 1) return [
        { label: "Desafio · Pedido", detail: narration[page.instruction].text, state: { solved: false } },
        { label: "Desafio · Resposta", detail: `${page.reply.speaker} · ${page.reply.translation}`, state: { solved: true } },
      ];
      const moments: Moment[] = page.rounds.map((round, index) => ({
        label: `Rodada ${index + 1} de ${page.rounds.length} · ${round.label}`,
        detail: round.instruction,
        state: { round: index === 0 ? 0 : 1, solved: false },
      }));
      return [...moments, {
        label: "Desafio · Resultado", detail: page.completeCaption || page.rounds.map(round => round.translation).join(" · "),
        state: { round: page.rounds.length === 1 ? 0 : 1, solved: true },
      }];
    }
  }
}

function buildGroups(): FirstDayRouteGroup[] {
  const groups: FirstDayRouteGroup[] = [{
    id: "intro", title: "Capa e prólogo",
    entries: [
      { id: "cover", title: coverCopy.title, label: "Capa", detail: coverCopy.subtitle.join(" "), state: { kind: "cover", position: 0 } },
      ...prologueOrder.map((step, index): FirstDayRouteEntry => ({
        id: `tutorial-${step}`, title: prologue[step].title, detail: prologue[step].caption,
        label: `Prólogo · Passo ${index + 1} de ${prologueOrder.length}`,
        state: { kind: "tutorial", position: 0, tutorialStep: step },
      })),
    ],
  }];

  for (const [index, page] of pages.entries()) {
    const position = index + 1;
    let group = groups[groups.length - 1];
    if (group.part !== page.part) {
      group = { id: `part-${page.part}`, title: page.partTitle, part: page.part, entries: [] };
      groups.push(group);
      const chapter = chapterOpeningAt(position);
      if (chapter) group.entries.push({
        id: `opening-${chapter}`, title: page.partTitle, label: "Abertura", detail: `Apresentação da parte ${chapter}.`,
        state: { kind: "opening", position, chapter },
      });
    }
    pageMoments(page).forEach(({ detail, label, state }, momentIndex) => group.entries.push({
      id: `${page.id}-${momentIndex + 1}`, title: page.title, detail, label,
      folio: firstDayFolio(position, state.count), state: { kind: "page", position, ...state },
    }));
  }

  groups[groups.length - 1].entries.push({
    id: "ending", title: "Aula concluída!", detail: "Rever a atividade ou voltar ao painel.", label: "Encerramento",
    state: { kind: "ending", position: pages.length },
  });
  return groups;
}

export const firstDayRouteGroups = buildGroups();
const entries = firstDayRouteGroups.flatMap(group => group.entries);

export function activeFirstDayRouteId(location: {
  position: number;
  tutorialStep?: PrologueStep | null;
  chapter?: ComicChapter;
  finished?: boolean;
} & PageMoment): string | undefined {
  if (location.tutorialStep) return `tutorial-${location.tutorialStep}`;
  if (location.chapter) return `opening-${location.chapter}`;
  if (location.finished) return "ending";
  if (location.position === 0) return "cover";

  // A partly assembled phrase belongs to its exercise. Reading an earlier
  // panel after solving a later one still selects that earlier panel's dialogue.
  let active: FirstDayRouteEntry | undefined;
  for (const entry of entries) {
    const target = entry.state;
    if (target.kind !== "page" || target.position !== location.position) continue;
    if (target.frame !== undefined && target.frame !== (location.frame ?? 0)) continue;
    if (target.round !== undefined && target.round !== (location.round ?? 0)) continue;
    if (target.solved !== undefined && target.solved !== (location.solved ?? false)) continue;
    if ((target.count ?? 0) <= (location.count ?? 0)) active = entry;
  }
  return active?.id;
}
