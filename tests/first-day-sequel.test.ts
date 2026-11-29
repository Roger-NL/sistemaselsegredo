import { describe, expect, it } from "vitest";
import { getSequelSteps, sequelPages } from "@/features/first-day/sequel-content";
import { sequelBalloonPrints, sequelSpeechBeats, sequelSpeechSplit } from "@/features/first-day/sequel-balloon-layout";
import { sequelHintSlots, sequelPlacementWithHints, sequelWordBank } from "@/features/first-day/sequel-word-bank";
import { sequelWordTranslation } from "@/features/first-day/sequel-word-translations";

function challenge(part: 3 | 4 | 5) {
  const page = sequelPages.find(page => page.part === part && page.kind === "Desafio");
  if (page?.kind !== "Desafio") throw new Error(`Missing challenge for Part ${part}`);
  return page;
}

describe("the last three parts of First Day", () => {
  it.each([3, 4, 5] as const)("keeps the teaching sequence in Part %s", part => {
    const chapter = sequelPages.filter(page => page.part === part);
    expect(chapter.map(page => page.kind)).toEqual([
      ...Array(part === 5 ? 7 : 2).fill("História"),
      "Tirinha", "Explicação", "Desafio",
    ]);
    expect(chapter.find(page => page.kind === "Tirinha")?.panels).toHaveLength(3);
  });

  it("only offers lines from Part 3 in the greeting challenge", () => {
    const lines = sequelPages.flatMap(page => page.part === 3 && page.kind === "História"
      ? page.panels.flatMap(({ line }) => line ? [line] : []) : []);
    const exercise = challenge(3).exercises[0];
    expect(exercise.solution.pt.map(index => exercise.bank.pt[index])).toEqual(["Prazer em te conhecer."]);
    for (const lang of ["pt", "en"] as const) {
      expect(exercise.bank[lang].every(option => lines.some(line => line[lang].includes(option)))).toBe(true);
    }
  });

  it("makes Léo and Rafael's interactive story panels assemblies in scene order", () => {
    for (const page of sequelPages) {
      if (page.kind !== "História" || page.id === "see-you-tomorrow-v2-goodbye") continue;
      const speakers = page.panels.flatMap(({ line }, index) =>
        line?.speaker === "Léo" || line?.speaker === "Rafael" ? [index] : []);
      const steps = getSequelSteps(page);
      expect(steps.map(step => step.panelIndex)).toEqual(speakers);
      expect(steps.every(step => step.exercise.mode === "assemble")).toBe(true);
    }
  });

  it("gives every speaking panel both sets of anchors and preserves split dialogue verbatim", () => {
    for (const page of sequelPages) {
      const panels = page.kind === "História" ? page.panels : page.kind === "Desafio" ? page.closing : undefined;
      for (const { line, art } of panels ?? []) {
        if (!line) continue;
        const id = art.image.src.split("/").at(-1)?.slice(0, -5) ?? "";
        expect(sequelBalloonPrints[id]?.desktop.mouth, id).toBeDefined();
        expect(sequelBalloonPrints[id]?.portrait.mouth, id).toBeDefined();
        const beats = sequelSpeechBeats[id];
        if (beats) {
          for (const lang of ["en", "pt"] as const) expect(beats.map(beat => beat[lang]).join(" "), id).toBe(line[lang]);
        }
      }
    }
  });

  it("assembles Rafael’s short acceptance in one balloon with a progressive translation", () => {
    const page = sequelPages.find(item => item.id === "see-you-tomorrow-v2-bell");
    if (page?.kind !== "História") throw new Error("Missing Part 5 bell scene");
    const panel = page.panels[0];
    const line = panel.line!;
    const { exercise } = getSequelSteps(page)[0];
    const { words, order } = sequelWordBank(exercise.bank.en, exercise.solution.en);
    const spoken = order.map(index => words[index]);
    expect(page.caption).toBe("O sinal toca. Rafael se levanta.");
    expect(line).toEqual({ speaker: "Rafael", en: "I’m in!", pt: "Tô dentro!" });
    expect(spoken.join(" ")).toBe(line.en);
    expect(sequelSpeechSplit("v2-rafael-despede", "en", line.en, spoken)).toBe(0);
    expect(sequelWordTranslation(line.en, "en", 1)).toBe("Tô…");
    expect(sequelWordTranslation(line.en, "en", spoken.length)).toBe(line.pt);
  });

  it("offers individual words and translates every assembly in both directions", () => {
    for (const page of sequelPages) {
      for (const { exercise } of getSequelSteps(page)) {
        if (exercise.mode !== "assemble") continue;
        for (const lang of ["en", "pt"] as const) {
          const other = lang === "en" ? "pt" : "en";
          const { words, order } = sequelWordBank(exercise.bank[lang], exercise.solution[lang]);
          expect(words.every(word => /^\S+$/.test(word))).toBe(true);
          const original = exercise.solution[lang].map(index => exercise.bank[lang][index]).join(" ");
          expect(order.map(index => words[index]).join(" ")).toBe(original);
          expect(sequelWordTranslation(original, lang, 0)).toBe("");
          expect(sequelWordTranslation(original, lang, 1), original).not.toBe("");
          expect(sequelWordTranslation(original, lang, order.length), original).toBe(
            exercise.solution[other].map(index => exercise.bank[other][index]).join(" "),
          );
        }
      }
    }
  });

  it("provides three hints in each long balloon and includes the next hint in the translation prefix", () => {
    const hints = sequelHintSlots([8, 20]);
    expect([...hints]).toEqual([1, 4, 6, 9, 14, 18]);
    const answer = Array.from({ length: 20 }, (_, index) => index);
    expect(sequelPlacementWithHints([], answer, hints)).toEqual([]);
    expect(sequelPlacementWithHints([0], answer, hints)).toEqual([0, 1]);
    expect(sequelPlacementWithHints([0, 1, 2], answer, hints)).toEqual([0, 1, 2]);
    expect([...sequelHintSlots([6])]).toEqual([]);
    expect(sequelWordTranslation("Hello, Leo! Nice to meet you.", "en", 1)).toBe("Olá,");
  });

  it("teaches a short thank-you before Ana’s invitation and finishes the cafeteria before basketball", () => {
    const chapter = sequelPages.filter(page => page.part === 5);
    const [meeting, thanks, invite, farewell, goodbye, wave, exit] = chapter;
    expect(chapter.map(page => page.id)).toEqual(
      ["meeting", "thanks", "invite", "bell", "goodbye", "wave", "exit", "strip", "explanation", "challenge"]
        .map(scene => `see-you-tomorrow-v2-${scene}`),
    );
    for (const page of [invite, goodbye, wave, exit]) expect(getSequelSteps(page)).toEqual([]);
    if (thanks.kind !== "História" || invite.kind !== "História") throw new Error("Missing Part 5 story pages");
    expect(thanks.panels).toHaveLength(1);
    expect(invite.panels).toHaveLength(1);
    expect(thanks.tip).toEqual({
      title: "Outras formas de agradecer",
      phrases: [{ line: "Thank you!", translation: "Obrigado!" }, { line: "Thanks a lot!", translation: "Muito obrigado!" }],
    });
    const lines = [meeting, thanks, invite, farewell, goodbye, wave, exit].flatMap(page => page.kind === "História"
      ? page.panels.flatMap(({ line }) => line ? [line] : []) : []);
    expect(lines.map(line => line.en)).toEqual([
      "Tomorrow at lunch?", "Right here.", "Thanks, man!", "Basketball after class?", "I’m in!", "See you after class!", "See you!",
    ]);
    expect(lines.map(line => line.pt)).toEqual([
      "Amanhã, no almoço?", "Aqui mesmo.", "Valeu, cara!", "Basquete depois da aula?", "Tô dentro!", "Até depois da aula!", "Até mais!",
    ]);
    expect([thanks, invite, farewell, goodbye, wave, exit].map(page => page.caption)).toEqual([
      "Léo empresta o gibi, e Rafael agradece pelo favor.",
      "Ana chama os dois pra jogar depois da aula.",
      "O sinal toca. Rafael se levanta.",
      "Na porta, Rafael confirma que vai ver os amigos quando a aula acabar.",
      "Ana e Léo acenam juntos. Eles ainda vão se ver hoje.",
      "Rafael volta pra aula com o gibi.",
    ]);
  });

  it("completes five basketball prompts and ends on the court", () => {
    const page = challenge(5);
    const steps = getSequelSteps(page);
    expect(steps.every(step => step.panelIndex === undefined)).toBe(true);
    expect(steps.map(({ exercise }) => exercise.mode)).toEqual(["choose", "choose", "assemble", "choose", "choose"]);
    expect(steps.map(({ exercise: { bank, solution, cloze } }) =>
      [cloze?.before, ...solution.en.map(index => bank.en[index]), cloze?.after].filter(Boolean).join(" ")
    )).toEqual(["Come with us!", "I can stay here.", "I need to leave now.", "Come here!", "Stay with us!"]);
    expect(steps[2].exercise.bank.en.filter((_, index) => !steps[2].exercise.solution.en.includes(index))).toEqual(["stay"]);
    expect(steps.map(({ exercise }) => exercise.scene?.speaker)).toEqual(["Ana", "Léo", "Rafael", "Léo", "Léo"]);
    expect(steps.map(({ exercise }) => exercise.scene?.art.image.src)).toEqual(
      ["outra-cesta", "bola", "caderno", "chama-ana", "fica-rafael"].map(scene => `/first-day-part-five/pc/quadra-desafio-${scene}.webp`),
    );
    expect(page.closing).toBeUndefined();
    expect(page.art).toEqual(steps[4].exercise.scene?.art);
  });

  it("leaves two hints in a new borrowing request", () => {
    const { bank, solution, prefilled } = challenge(4).exercises[0];
    const { words, order } = sequelWordBank(bank.en, solution.en);
    const sentence = order.map(index => words[index]).join(" ");
    expect(sentence).toBe("Would you lend me your comic today, Leo?");
    expect(solution.pt.map(index => bank.pt[index]).join(" ")).toBe("Você me emprestaria seu gibi hoje, Léo?");
    expect(prefilled?.en.map(slot => words[order[slot]])).toEqual(["Would", "your"]);
    expect(order.length - prefilled!.en.length).toBe(6);
    const storyLines = sequelPages.filter(page => page.part === 4 && page.kind === "História")
      .flatMap(page => page.kind === "História" ? page.panels.map(panel => panel.line?.en) : []);
    expect(storyLines.every(line => !line?.includes(sentence))).toBe(true);
  });
});
