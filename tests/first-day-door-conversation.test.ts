// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirstDay } from "@/features/first-day/FirstDay";
import { createReadAlong } from "@/features/first-day/ReadAlongText";
import { dubbedRecordings } from "@/features/first-day/first-day-dub-word-times";
import { pages } from "@/features/first-day/content";
import { decodeFirstDayProgress, encodeFirstDayProgress, initialFirstDayProgress } from "@/features/first-day/first-day-progress";
import type { FirstDayVoiceClip } from "@/features/first-day/narration";

const play = vi.hoisted(() => vi.fn());
const playScene = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/features/first-day/useFirstDayNarration", () => ({
  useFirstDayNarration: () => ({ play, playScene, pause: vi.fn(), stop: vi.fn(), playing: null, readAlong,
    gate, resume: vi.fn(), readProgress: () => 0 }),
}));

let root: Root;
let container: HTMLElement;
let readAlong: ReturnType<typeof createReadAlong>;
let gate: "playing" | "resume" | null;
const storage = "basedspeak:first-day:v1";
const door = "close-the-door";

function expectFolio(number: number) {
  const progress = container.querySelector<HTMLProgressElement>('progress[aria-label="Etapa no percurso"]');
  expect(progress?.value).toBe(number);
  expect(progress?.max).toBe(36);
  expect(progress?.previousElementSibling?.textContent).toBe(`${number} / 36`);
}

function imagePath(panel: Element | null | undefined) {
  const image = panel?.querySelector("img");
  return image ? new URL(image.src).pathname : undefined;
}

function stubLoadedPageImages() {
  const requestedImages: string[] = [];
  vi.stubGlobal("Image", class {
    onload: (() => void) | null = null;
    naturalWidth = 1280;
    decode = async () => {};
    set src(source: string) {
      requestedImages.push(source);
      queueMicrotask(() => this.onload?.());
    }
  });
  return requestedImages;
}

function stubFailedPageImages() {
  vi.stubGlobal("Image", class {
    onerror: (() => void) | null = null;
    set src(_source: string) { queueMicrotask(() => this.onerror?.()); }
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  readAlong = createReadAlong();
  gate = null;
  play.mockClear();
  playScene.mockClear();
  replace.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.removeItem(storage);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([false, true])("returns to the main menu only when the learner confirms a full reset (%s)", all => {
  localStorage.setItem(storage, JSON.stringify({ pageId: null, sound: false, counts: { "ask-to-sit": 5 } }));
  act(() => root.render(createElement(FirstDay)));
  expect(container.querySelector('[aria-label="Voltar ao menu principal"]')?.getAttribute("href")).toBe("/dashboard");
  expect(container.querySelector(".fd-menu a")?.getAttribute("href")).toBe("/dashboard");
  const dialog = container.querySelector<HTMLDialogElement>("#fd-progress-reset")!;
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Reiniciar progresso"]')!.click());
  expect(dialog.open).toBe(true);
  act(() => dialog.querySelector<HTMLInputElement>(all ? ".fd-reset-option-all input" : "label:nth-of-type(2) input")!.click());
  expect(replace).not.toHaveBeenCalled();
  act(() => dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
  expect(dialog.open).toBe(false);
  expect(JSON.parse(localStorage.getItem(storage)!).counts).toEqual(all ? {} : { "ask-to-sit": 5 });
  if (all) expect(replace).toHaveBeenCalledExactlyOnceWith("/dashboard");
  else expect(replace).not.toHaveBeenCalled();
});

it.each([false, true])("persists a reset from the cover opened through Percurso (%s)", async all => {
  const first = pages.find(page => page.part === 1)!;
  const second = pages.find(page => page.part === 2)!;
  const saved = { ...initialFirstDayProgress, position: 2, tutorialSeen: true, sound: false,
    readPages: [first.id, second.id] };
  localStorage.setItem(storage, encodeFirstDayProgress(saved));
  act(() => root.render(createElement(FirstDay)));
  const menu = container.querySelector<HTMLDialogElement>(".fd-menu")!;
  menu.showModal = () => { menu.open = true; };
  menu.close = () => { menu.open = false; };
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Abrir percurso da aula"]')!.click());
  await act(async () => container.querySelector<HTMLButtonElement>('[data-route-entry="cover"]')!.click());
  const dialog = container.querySelector<HTMLDialogElement>("#fd-progress-reset")!;
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Reiniciar progresso"]')!.click());
  act(() => dialog.querySelector<HTMLInputElement>(all ? ".fd-reset-option-all input" : "label:first-of-type input")!.click());
  expect(decodeFirstDayProgress(localStorage.getItem(storage))).toMatchObject(saved);
  act(() => dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
  const result = decodeFirstDayProgress(localStorage.getItem(storage));
  expect(result.position).toBe(all ? 0 : 1);
  expect(result.tutorialSeen).toBe(!all);
  expect(result.sound).toBe(false);
  expect(result.readPages).toEqual(all ? undefined : [second.id]);
  if (all) expect(replace).toHaveBeenCalledExactlyOnceWith("/dashboard");
  else expect(replace).not.toHaveBeenCalled();
});

it("reveals the tutorial translation on request and records completion only after the final step", async () => {
  stubLoadedPageImages();
  vi.stubGlobal("scrollTo", vi.fn());
  localStorage.setItem(storage, JSON.stringify({ pageId: null, sound: false, tutorialSeen: false, counts: {} }));
  const saved = () => JSON.parse(localStorage.getItem(storage)!);
  const mount = () => {
    act(() => root.render(createElement(FirstDay)));
    Object.assign(container.querySelector("dialog.fd-menu")!, { close: vi.fn() });
  };
  const tutorial = () => container.querySelector(".fd-tutorial")?.getAttribute("data-step");
  const start = () => container.querySelector<HTMLButtonElement>(".fd-cover-nav button[data-lesson-button]")!;
  const next = () => container.querySelector<HTMLButtonElement>(".fd-tutorial-footer button")!;
  const lookup = () => container.querySelector<HTMLButtonElement>(".fd-tutorial-lookup")!;

  mount();
  act(() => start().click());
  expect(tutorial()).toBe("intro");
  expect(next().disabled).toBe(true);
  expect(container.querySelector("#fd-tutorial-lookup-translation")?.textContent).toBe("");
  act(() => lookup().click());
  expect(container.querySelector("#fd-tutorial-lookup-translation")?.textContent).toBe("Sim!");
  expect(next().disabled).toBe(false);
  expect(saved().tutorialSeen).toBe(false);

  act(() => root.unmount());
  root = createRoot(container);
  mount();
  act(() => start().click());
  expect(tutorial()).toBe("intro");
  act(() => lookup().click());
  act(() => next().click());
  expect(tutorial()).toBe("drag");
  for (const word of ["Hi", "there!"]) {
    const piece = container.querySelector<HTMLButtonElement>(`[data-lesson-drag-source="${word}"]`)!;
    const balloon = container.querySelector('[data-lesson-drop="tutorial-balloon"]')!;
    act(() => piece.click());
    act(() => balloon.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  }
  act(() => next().click());
  expect(tutorial()).toBe("language");
  act(() => next().click());
  expect(tutorial()).toBe("arrival");
  expect(saved().tutorialSeen).toBe(false);
  await act(async () => next().click());
  expect(tutorial()).toBeUndefined();
  expect(saved()).toMatchObject({ pageId: "ask-to-sit", tutorialSeen: true });
});

it("enters an action with missing artwork and still requires the learner to fill the balloon", async () => {
  stubFailedPageImages();
  vi.stubGlobal("scrollTo", vi.fn());
  localStorage.setItem(storage, JSON.stringify({ pageId: null, sound: false, tutorialSeen: true, counts: {} }));
  act(() => root.render(createElement(FirstDay)));
  Object.assign(container.querySelector("dialog.fd-menu")!, { close: vi.fn() });

  await act(async () => container.querySelector<HTMLButtonElement>(".fd-cover-nav button[data-lesson-button]")!.click());
  expect(container.querySelector("[data-first-day-page]")?.getAttribute("data-first-day-page")).toBe("ask-to-sit");
  const image = container.querySelector<HTMLImageElement>(".fd1-scene img")!;
  const description = image.alt;
  expect(description.length).toBeGreaterThan(0);
  act(() => image.dispatchEvent(new Event("error")));
  expect(container.querySelector(".fd-art-fallback")?.textContent).toContain(description);

  const forward = container.querySelector<HTMLButtonElement>(".fd1-nav > [data-lesson-button]")!;
  expect(forward.disabled).toBe(true);
  const balloon = container.querySelector('[data-lesson-drop="first-day-bubble"]')!;
  for (let index = 0; index < 5; index++) {
    const piece = container.querySelector<HTMLButtonElement>(`[data-lesson-drag-source="word-${index}"]`)!;
    act(() => piece.click());
    act(() => balloon.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  }
  expect(forward.disabled).toBe(false);
});

it("continues after a bounded wait when an image never settles", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("Image", class {});
  vi.stubGlobal("scrollTo", vi.fn());
  localStorage.setItem(storage, JSON.stringify({ pageId: null, sound: false, tutorialSeen: true, counts: {} }));
  act(() => root.render(createElement(FirstDay)));
  Object.assign(container.querySelector("dialog.fd-menu")!, { close: vi.fn() });

  act(() => container.querySelector<HTMLButtonElement>(".fd-cover-nav button[data-lesson-button]")!.click());
  expect(container.querySelector(".fd-art-status")?.textContent).toBe("Carregando o quadro…");
  await act(async () => vi.advanceTimersByTimeAsync(1500));
  expect(container.querySelector("[data-first-day-page]")?.getAttribute("data-first-day-page")).toBe("ask-to-sit");
  expect(container.querySelector(".fd-art-status")).toBeNull();
});

it("opens a route preview and advances to its second frame when artwork fails", async () => {
  stubFailedPageImages();
  vi.stubGlobal("scrollTo", vi.fn());
  localStorage.setItem(storage, JSON.stringify({ pageId: null, sound: false, tutorialSeen: true, counts: {} }));
  act(() => root.render(createElement(FirstDay)));
  const dialog = container.querySelector<HTMLDialogElement>("dialog.fd-menu")!;
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };

  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Abrir percurso da aula"]')!.click());
  expect(dialog.querySelector('[aria-label="Modo dev"]')).toBeNull();
  // This route entry previews the first frame with its activity already solved.
  await act(async () => dialog.querySelector<HTMLButtonElement>('[data-route-entry="see-you-tomorrow-v2-meeting-2"]')!.click());
  expect(container.querySelector(".fd1-balloon .fd1-spoken-line")?.textContent).toBe("Tomorrow at lunch?");

  await act(async () => container.querySelector<HTMLButtonElement>(".fd1-nav button[data-lesson-button]")!.click());
  expect(container.querySelector(".fd1-scene img")?.getAttribute("src")).toContain("v2-leo-confirma.webp");
  expect(JSON.parse(localStorage.getItem(storage)!).pageId).toBeNull();
});

it.each([
  ["close-the-door", "Can"],
  ["the-comic-5", "Where"],
  ["meet-leo-v2-challenge", "Nice to meet you."],
  ["borrow-comic-v2-challenge", "you"],
  ["see-you-tomorrow-v2-challenge", "Come with us!"],
] as const)("hints the first actionable piece in %s without submitting it", (pageId, word) => {
  localStorage.setItem(storage, JSON.stringify({ pageId, sound: false }));
  act(() => root.render(createElement(FirstDay)));
  expect(container.querySelector("[data-fd-hinted]")).toBeNull();
  act(() => container.querySelector<HTMLButtonElement>(".fd-challenge-hint")!.click());
  expect(container.querySelectorAll("[data-fd-hinted]")).toHaveLength(1);
  expect(container.querySelector("[data-fd-hinted]")?.textContent).toBe(word);
  expect(container.querySelector<HTMLButtonElement>(".fd1-challenge-next")?.disabled).toBe(true);
  expect(container.querySelector(".fd-sequel-confirmation")).toBeNull();
});

it("moves the hint through page 12, supports undo and clear, and hints Ana’s reply", () => {
  localStorage.setItem(storage, JSON.stringify({ pageId: "the-comic-5", sound: false }));
  act(() => root.render(createElement(FirstDay)));
  const button = (label: string) => [...container.querySelectorAll<HTMLButtonElement>("button")]
    .find(item => item.textContent?.trim() === label)!;
  const place = (word: string) => {
    act(() => button(word).click());
    act(() => container.querySelector('[data-lesson-drop="first-day-bubble"]')!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  };
  const hint = () => act(() => button("Dica").click());
  place("Where");
  hint();
  expect(container.querySelector("[data-fd-hinted]")?.textContent).toBe("is");
  place("Here");
  hint();
  expect(container.querySelector(".fd-hint-correction")?.textContent).toBe("Desfaça o último para seguir a dica.");
  act(() => button("Desfazer o último").click());
  hint();
  expect(container.querySelector("[data-fd-hinted]")?.textContent).toBe("is");
  act(() => button("Limpar tudo").click());
  hint();
  expect(container.querySelector("[data-fd-hinted]")?.textContent).toBe("Where");
  for (const word of ["Where", "is", "the", "comic?"]) place(word);
  act(() => button("Conferir").click());
  expect(container.querySelector(".fd1-caption")?.textContent).toContain("Ana aponta para o gibi num banco mais distante.");
  hint();
  expect(container.querySelector("[data-fd-hinted]")?.textContent).toBe("It’s there.");
});

it.each([
  ["the-comic-1", "dub-p08-intro", ".fd1-caption", "Rafael"],
  ["meet-leo-v2-explanation", "dub-p16-this-note", ".fd1-rule-note", "Ana"],
  ["borrow-comic-v2-strip", "dub-p20-permit-setup", "figcaption", "Léo"],
  ["see-you-tomorrow-v2-challenge", "dub-p32-prompt", "legend", "Ana"],
] as const)("underlines only the spoken word for %s and clears on pause", (pageId, clip: FirstDayVoiceClip, selector, word) => {
  localStorage.setItem(storage, JSON.stringify({ pageId, sound: true }));
  act(() => root.render(createElement(FirstDay)));
  const player = document.createElement("audio");
  vi.spyOn(player, "readyState", "get").mockReturnValue(2);
  const paused = vi.spyOn(player, "paused", "get").mockReturnValue(false);
  const [start, end] = dubbedRecordings[clip]!.times[0];
  player.currentTime = (start + end) / 200;
  let detach: (() => void) | undefined;
  act(() => { detach = readAlong.follow(player, clip); });
  const highlighted = container.querySelectorAll("[data-read-along-active]");
  expect(highlighted).toHaveLength(1);
  expect(highlighted[0].textContent).toBe(word);
  expect(highlighted[0].closest(selector)).not.toBeNull();
  paused.mockReturnValue(true);
  act(() => { player.dispatchEvent(new Event("pause")); });
  expect(container.querySelector("[data-read-along-active]")).toBeNull();
  act(() => detach?.());
});

it("reveals Ana's reply on a correct answer, plays both speakers, and restores independent replay", () => {
  localStorage.setItem(storage, JSON.stringify({
    pageId: door, sound: true, attempts: { [door]: { placed: [0, 1, 2, 3, 4] } },
  }));
  act(() => root.render(createElement(FirstDay)));
  expect(container.textContent).not.toContain("It’s noisy out there.");
  const forward = container.querySelector<HTMLButtonElement>(".fd1-challenge-next")!;
  expect(forward.disabled).toBe(true);
  const check = Array.from(container.querySelectorAll("button")).find(button => button.textContent?.includes("Conferir"));
  expect(check?.disabled).toBe(false);
  act(() => check!.click());
  expect(forward.disabled).toBe(false);
  expect(forward.querySelector(".fd1-challenge-next-unlock")).not.toBeNull();
  expect(playScene).toHaveBeenCalledWith(["challenge-door", "ana-door-reply"], true, true, false);

  act(() => root.unmount());
  play.mockClear();
  root = createRoot(container);
  act(() => root.render(createElement(FirstDay)));
  expect(container.textContent).toContain("Can I close the door?");
  expect(container.querySelector(".fd1-balloon .fd1-translation")?.textContent).toBe("Posso fechar a porta?");
  const ana = container.querySelector<HTMLButtonElement>("button[aria-label*='Sure! It’s noisy out there.']");
  expect(ana?.parentElement?.textContent).toContain("Sure! It’s noisy out there.");
  expect(ana?.parentElement?.querySelector(".fd1-translation")?.textContent).toBe("Claro! Está barulhento lá fora.");
  const word = Array.from(ana!.parentElement!.querySelectorAll("button")).find(button => button.textContent === "noisy")!;
  act(() => word.click());
  expect(container.querySelector(".fd-word-definition")?.textContent).toContain("barulhento");
  expect(play).not.toHaveBeenCalled();
  act(() => ana!.click());
  expect(play).toHaveBeenCalledExactlyOnceWith(["ana-door-reply"], undefined);
  const listen = container.querySelector<HTMLButtonElement>('button[aria-label="Ouvir narração em português"]')!;
  expect(container.querySelector(".fd1-caption")?.textContent).toContain("A porta está aberta.");
  expect(container.textContent).toContain("Can I close the door?");
  expect(container.textContent).toContain("Sure! It’s noisy out there.");
  act(() => listen.click());
  expect(play).toHaveBeenLastCalledWith(["door-instruction-pt"], undefined);
  act(() => ana!.click());
  expect(play).toHaveBeenLastCalledWith(["ana-door-reply"], undefined);
});

it("plays only the English character recording, with Portuguese narration and written translation", () => {
  localStorage.setItem(storage, JSON.stringify({ pageId: "ana-makes-room", sound: true }));
  act(() => root.render(createElement(FirstDay)));

  expect(container.querySelector(".fd1-caption p")?.textContent).toBe("Ana levanta os olhos e afasta a bolsa.");
  expect(container.querySelector(".fd1-spoken-line[lang='en']")?.textContent).toBe("Sure!");
  expect(container.querySelector(".fd1-translation[lang='pt-BR']")?.textContent).toBe("Claro!");
  expect(container.querySelector("h1")?.textContent).toBe("Ana abre espaço");
  expect(container.querySelector(".fd1-language-preview")).toBeNull();
  const replay = container.querySelector<HTMLButtonElement>('button[aria-label="Ouvir fala: Sure!"]')!;
  act(() => replay.click());
  expect(play).toHaveBeenLastCalledWith(["ana-sure"], undefined);
  const listen = container.querySelector<HTMLButtonElement>('button[aria-label="Ouvir narração em português"]')!;
  act(() => listen.click());
  expect(play).toHaveBeenLastCalledWith(["ana-looks-up-pt"], undefined);
});

it("keeps the question and retry feedback in Portuguese and all options in English", () => {
  localStorage.setItem(storage, JSON.stringify({ pageId: "meet-leo-v2-challenge", sound: false }));
  act(() => root.render(createElement(FirstDay)));
  const question = container.querySelector(".fd-sequel-exercise legend");
  const choices = [...container.querySelectorAll<HTMLButtonElement>("[data-choice] button")];
  expect(question?.textContent).toBe("Ana acabou de apresentar vocês. O que você diz ao Léo?");
  expect(question?.getAttribute("lang")).toBe("pt-BR");
  expect(choices.map(button => button.textContent)).toEqual(["I loved it!", "Nice to meet you.", "Do you like comics too?"]);
  expect(container.querySelector(".fd1-language-preview")).toBeNull();

  act(() => choices[0].click());
  expect(container.textContent).toContain("Tente outra opção.");
  expect(choices[0].closest("[lang]")?.getAttribute("lang")).toBe("en");
});

it.each([
  ["permission-rule", "Peça permissão", "Can I", ["permission-rule"]],
  ["the-comic-4", "Como dizer onde algo está", "Para perguntar onde está o caderno, Ana diz “Where is my notebook?”", [
    "dub-p11-intro", "dub-p11-here", "dub-p11-here-note", "dub-p11-there", "dub-p11-there-note", "dub-p11-where", "dub-p11-where-note",
  ]],
  ["meet-leo-v2-explanation", "Quem está sendo apresentado?", "“This” indica alguém que está perto", [
    "dub-p16-intro", "dub-p16-this-rafael", "dub-p16-this-note", "dub-p16-meet-leo", "dub-p16-meet-note",
  ]],
  ["borrow-comic-v2-explanation", "O que muda antes de “take”?", "Aqui, “take” quer dizer “levar”", [
    "dub-p21-intro", "dub-p21-permit", "dub-p21-permit-note", "dub-p21-help", "dub-p21-help-note", "dub-p21-ask", "dub-p21-ask-note",
  ]],
  ["see-you-tomorrow-v2-explanation", "Vir, ficar e ir embora", "Quando Ana diz “Come here!”", [
    "dub-p31-intro", "dub-p31-come", "dub-p31-come-note", "dub-p31-stay", "dub-p31-stay-note", "dub-p31-leave", "dub-p31-leave-note",
  ]],
])("keeps %s in Portuguese except for the English expressions being taught", (pageId, title, excerpt, clips) => {
  localStorage.setItem(storage, JSON.stringify({ pageId, sound: true, readingLanguage: "en" }));
  act(() => root.render(createElement(FirstDay)));

  const heading = container.querySelector("#fd-page-title");
  const intro = container.querySelector(".fd1-rule-intro");
  const listen = container.querySelector<HTMLButtonElement>("button.fd-narration-control");
  expect(heading?.textContent).toBe(title);
  expect(heading?.getAttribute("lang")).toBe("pt-BR");
  expect(intro?.getAttribute("lang")).toBe("pt-BR");
  expect(intro?.textContent).toContain(excerpt);
  expect(container.querySelector(".fd1-rule-examples [lang='en']")).not.toBeNull();
  expect(container.querySelector(".fd1-language-preview")).toBeNull();

  expect(listen?.getAttribute("aria-label")).toBe(pageId === "permission-rule" ? "Ouvir narração em português" : "Ouvir esta página");
  act(() => listen!.click());
  expect(play).toHaveBeenCalledExactlyOnceWith(clips, undefined);
  if (pageId === "permission-rule") {
    const examples = container.querySelector<HTMLButtonElement>('button[aria-label="Ouvir exemplos"]')!;
    act(() => examples.click());
    expect(play).toHaveBeenLastCalledWith(["dub-p06-seat", "dub-p06-seat-note", "dub-p06-open", "dub-p06-open-note"], undefined);
  }
});

it("gives each introduction example its own explanation and illustration", () => {
  localStorage.setItem(storage, JSON.stringify({ pageId: "meet-leo-v2-explanation", sound: false }));
  act(() => root.render(createElement(FirstDay)));

  const panels = [...container.querySelectorAll(".fd1-rule-examples figure")];
  expect(panels.map(panel => panel.querySelector(".fd1-study-line")?.textContent)).toEqual([
    "Leo, this is Rafael.", "Rafael, meet Leo.",
  ]);
  expect(panels.map(panel => panel.querySelector(".fd1-rule-note")?.textContent)).toEqual([
    "Ana chama Léo antes da vírgula. Depois, diz “this is Rafael” para apresentar Rafael.",
    "Ana chama Rafael e usa “meet Leo” para convidá-lo a conhecer Léo.",
  ]);
  expect(panels.map(imagePath)).toEqual([
    "/first-day-part-three/pc/explicacao-this-is-rafael.webp",
    "/first-day-part-three/pc/explicacao-meet-leo.webp",
  ]);
});

it.each([
  ["meet-leo-v2-explanation", ["This", "is", "Rafael / Leo"]],
  ["borrow-comic-v2-explanation", ["You can / Can you / Can I", "take", "it / the tray"]],
] as const)("uses the three color-coded phrase pieces for %s", (pageId, tokens) => {
  localStorage.setItem(storage, JSON.stringify({ pageId, sound: false }));
  act(() => root.render(createElement(FirstDay)));

  const formula = container.querySelector(".fd1-rule-formula");
  const pieces = [...(formula?.querySelectorAll(".fd1-rule-piece") ?? [])];
  expect(pieces.map(piece => piece.querySelector("[lang='en']")?.textContent)).toEqual(tokens);
  expect(pieces.map(piece => piece.getAttribute("data-tone"))).toEqual(["can", "person", "verb"]);
  expect(formula?.querySelectorAll(".fd1-rule-plus")).toHaveLength(2);
});

it.each([
  ["the-comic-4", "Palavras de lugar", ["Here", "There", "Where"],
    ["aqui · perto de quem fala", "ali · mais longe", "onde · pergunta o lugar"]],
  ["see-you-tomorrow-v2-explanation", "Verbos e significados", ["come", "stay", "leave"],
    ["vir pra perto", "continuar no lugar", "sair do lugar"]],
] as const)("shows three independent, color-coded words for %s", (pageId, label, words, definitions) => {
  localStorage.setItem(storage, JSON.stringify({ pageId, sound: false }));
  act(() => root.render(createElement(FirstDay)));

  const formula = container.querySelector(`[aria-label="${label}"]`)!;
  const pieces = [...formula.querySelectorAll(".fd1-rule-piece")];
  expect(pieces.map(piece => piece.querySelector("[lang='en']")?.textContent)).toEqual(words);
  expect(pieces.map(piece => piece.querySelector("[lang='pt-BR']")?.textContent)).toEqual(definitions);
  expect(pieces.map(piece => piece.getAttribute("data-tone"))).toEqual(["can", "person", "verb"]);
  expect(formula.querySelector(".fd1-rule-plus")).toBeNull();
  expect(container.querySelectorAll(".fd1-rule-examples[data-panel-count='3'] .fd1-rule-note")).toHaveLength(3);
});

it.each([
  ["see-you-tomorrow-v2-strip", "tirinha", ["Come play with us!", "I can stay for one more game.", "I have to leave now."],
    ["Vem jogar com a gente!", "Posso ficar pra mais uma partida.", "Tenho que ir embora agora."], ["Come", "stay", "leave"]],
  ["see-you-tomorrow-v2-explanation", "explicacao", ["Come here!", "Stay with us!", "I need to leave."],
    ["Vem aqui!", "Fica com a gente!", "Preciso ir embora."], ["Come", "Stay", "leave"]],
] as const)("pairs distinct basketball illustrations and highlighted verbs for %s", (pageId, art, lines, translations, focus) => {
  localStorage.setItem(storage, JSON.stringify({ pageId, sound: false }));
  act(() => root.render(createElement(FirstDay)));

  expectFolio(art === "tirinha" ? 30 : 31);
  const panels = [...container.querySelectorAll("figure.fd1-study-panel")];
  expect(panels.map(panel => panel.querySelector(".fd1-study-line")?.textContent)).toEqual(lines);
  expect(panels.map(panel => panel.querySelector(".fd1-study-translation")?.textContent)).toEqual(translations);
  expect(panels.map(panel => panel.querySelector("mark .fd-gloss-word")?.textContent)).toEqual(focus);
  const sources = ["come", "stay", "leave"].map(verb => `/first-day-part-five/pc/quadra-${art}-${verb}.webp`);
  expect(panels.map(imagePath)).toEqual(sources);
  expect(panels.map(panel => panel.querySelector("source")?.getAttribute("srcset"))).toEqual(sources);
});

it.each([
  ["borrow-comic-v2-strip", "tirinha", ["take", "take", "take"]],
  ["borrow-comic-v2-explanation", "explicacao", ["You can", "Can you", "Can I"]],
] as const)("pairs the three take lines with the %s illustrations and emphasis", (pageId, art, focus) => {
  localStorage.setItem(storage, JSON.stringify({ pageId, sound: false }));
  act(() => root.render(createElement(FirstDay)));

  const panels = [...container.querySelectorAll("figure.fd1-study-panel")];
  expect(panels.map(panel => panel.querySelector(".fd1-study-line")?.textContent)).toEqual([
    "You can take it.", "Can you take it?", "Can I take it?",
  ]);
  expect(panels.map(panel => panel.querySelector("mark")?.textContent)).toEqual(focus);
  expect(panels.map(imagePath)).toEqual(
    ["gibi", "bandeja", "copo"].map(object => `/first-day-part-four/pc/take-${art}-${object}.webp`),
  );
  expect(container.querySelectorAll(".fd1-rule-note")).toHaveLength(art === "explicacao" ? 3 : 0);
});

it.each([
  [door, "A porta está aberta."],
  ["the-comic-5", "Monte a pergunta de Rafael para descobrir onde está o gibi."],
  ["meet-leo-v2-challenge", "Ana acabou de apresentar vocês."],
  ["borrow-comic-v2-challenge", "Peça ao Léo para te emprestar o gibi hoje."],
  ["see-you-tomorrow-v2-challenge", "Ana e Léo vão jogar na outra cesta."],
])("uses a Portuguese prompt and no translation control for %s", (pageId, prompt) => {
  localStorage.setItem(storage, JSON.stringify({ pageId, sound: false, readingLanguage: "en" }));
  act(() => root.render(createElement(FirstDay)));

  expect(container.querySelector("main[data-fd-challenge-theme]")?.getAttribute("data-first-day-page")).toBe(pageId);
  expect(container.querySelector<HTMLButtonElement>(".fd1-challenge-next")?.disabled).toBe(true);
  expect(container.querySelector(".fd1-challenge-next-film")?.textContent).toBe("Acerte o desafio");
  expect(container.querySelector(".fd1-language-preview")).toBeNull();
  const question = container.querySelector(".fd2-question, .fd-sequel-exercise legend") ?? container.querySelector(".fd1-caption p");
  expect(question?.textContent).toContain(prompt);
  expect(question?.closest("[lang]")?.getAttribute("lang")).toBe("pt-BR");
});

it("explains the locked Part 4 button and animates only a newly correct answer", () => {
  localStorage.setItem(storage, JSON.stringify({ pageId: "meet-leo-v2-challenge", sound: false }));
  act(() => root.render(createElement(FirstDay)));

  const forward = () => container.querySelector<HTMLButtonElement>('button[aria-label="Ir para a Parte 4"]')!;
  const film = () => forward().querySelector(".fd1-challenge-next-film");
  const choices = container.querySelectorAll<HTMLButtonElement>("[data-choice] button");
  expect(forward().disabled).toBe(true);
  expect(forward().querySelector(`#${forward().getAttribute("aria-describedby")}`)?.textContent).toBe("Acerte o desafio");
  expect(film()?.querySelector(".lucide-lock")).not.toBeNull();
  expect(forward().querySelector(".fd1-challenge-next-copy")?.textContent).toBe("Ir para a Parte 4");

  act(() => choices[0].click());
  expect(forward().disabled).toBe(true);
  expect(forward().querySelector("[data-fd-unlocking]")).toBeNull();

  act(() => choices[1].click());
  expect(forward().disabled).toBe(false);
  expect(forward().hasAttribute("aria-describedby")).toBe(false);
  expect(film()?.querySelector(".fd1-challenge-next-unlock")).not.toBeNull();

  act(() => root.unmount());
  root = createRoot(container);
  act(() => root.render(createElement(FirstDay)));
  expect(forward().disabled).toBe(false);
  expect(film()).toBeNull();
});

it("translates the question as it is built and unlocks Part 3 only after Ana’s correct answer", () => {
  localStorage.setItem(storage, JSON.stringify({ pageId: "the-comic-5", sound: false }));
  act(() => root.render(createElement(FirstDay)));

  const forward = container.querySelector<HTMLButtonElement>(".fd1-challenge-next")!;
  const check = () => [...container.querySelectorAll<HTMLButtonElement>(".fd1-check-actions button")]
    .find(button => button.textContent === "Conferir")!;
  expect(forward.disabled).toBe(true);
  const tiles = [...container.querySelectorAll<HTMLButtonElement>('[aria-label="Faixa de palavras"] button')];
  expect(tiles.map(tile => tile.textContent)).toEqual(["Here", "is", "comic?", "Where", "There", "the"]);
  function place(index: number) {
    const word = container.querySelector<HTMLButtonElement>(`[data-lesson-drag-source="word-${index}"]`)!;
    const slot = container.querySelector('[data-lesson-drop="first-day-bubble"]')!;
    act(() => word.click());
    act(() => slot.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  }
  const translations = ["Onde…", "Onde está…", "Onde está o…", "Onde está o gibi?"];
  for (const [step, index] of [2, 3, 0, 1].entries()) {
    place(index);
    expect(container.querySelector(".fd2-assembly .fd1-translation")?.textContent).toBe(translations[step]);
  }
  expect(check().disabled).toBe(false);
  act(() => check().click());
  expect(forward.disabled).toBe(true);
  const choices = [...container.querySelectorAll<HTMLButtonElement>("[data-choice] button")];
  expect(choices.map(choice => choice.textContent)).toEqual(["It’s here.", "It’s there.", "Is it there?"]);
  expect(choices[0].closest("[lang]")?.getAttribute("lang")).toBe("en");
  act(() => choices[0].click());
  act(() => check().click());
  expect(forward.disabled).toBe(true);
  expect(container.querySelector('[data-result="incorrect"]')?.textContent).toContain("Ana já sabe onde está o gibi. Repare na distância.");
  act(() => choices[2].click());
  act(() => check().click());
  expect(forward.disabled).toBe(true);
  act(() => choices[1].click());
  act(() => check().click());
  expect(forward.disabled).toBe(false);
  expect(forward.querySelector(".fd1-challenge-next-unlock")).not.toBeNull();
  expect(container.querySelector(".fd2-reply-balloon .fd1-spoken-line")?.textContent).toBe("It’s there.");
  expect(container.querySelector(".fd2-reply-balloon .fd1-translation")?.textContent).toBe("Está ali.");
});

it.each([[1, 5], [undefined, 4]])("opens question one from the explanation after saved challenge version %s", async (version, completed) => {
  const pageId = "see-you-tomorrow-v2-challenge";
  const requestedImages = stubLoadedPageImages();
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("prefers-reduced-motion"), addEventListener() {}, removeEventListener() {} }));
  localStorage.setItem(storage, JSON.stringify({
    pageId: "see-you-tomorrow-v2-explanation", sound: false, sequelActivityVersion: 2,
    partFiveChallengeVersion: version, counts: { "ask-to-sit": 5, [pageId]: completed }, demoCompleted: true,
  }));
  act(() => root.render(createElement(FirstDay)));
  expectFolio(31);

  Object.assign(container.querySelector("dialog.fd-menu")!, { close: vi.fn() });
  const next = [...container.querySelectorAll<HTMLButtonElement>(".fd1-nav button")].find(button => button.textContent === "Próxima")!;
  await act(async () => next.click());
  expectFolio(32);
  expect(container.querySelector("main")?.getAttribute("data-first-day-page")).toBe(pageId);
  expect(container.querySelector(".fd-sequel-exercise legend")?.textContent).toContain("Ana e Léo vão jogar na outra cesta.");
  expect(requestedImages).toContain("/first-day-part-five/pc/quadra-desafio-outra-cesta.webp");
  expect(container.querySelector<HTMLButtonElement>(".fd1-challenge-next")?.disabled).toBe(true);
  const saved = JSON.parse(localStorage.getItem(storage)!);
  expect(saved).toMatchObject({ pageId, demoCompleted: true, partFiveChallengeVersion: 2, counts: { "ask-to-sit": 5 } });
  expect(saved.counts[pageId]).toBeUndefined();
});

it("numbers the five court questions and unlocks completion only after the last answer", () => {
  const pageId = "see-you-tomorrow-v2-challenge";
  localStorage.setItem(storage, JSON.stringify({ pageId, sound: false, sequelActivityVersion: 2, partFiveChallengeVersion: 2 }));
  act(() => root.render(createElement(FirstDay)));

  const forward = container.querySelector<HTMLButtonElement>(".fd1-challenge-next")!;
  const button = (label: string) => [...container.querySelectorAll<HTMLButtonElement>("button")]
    .find(item => item.textContent === label)!;
  function choose(label: string) {
    act(() => button(label).click());
  }
  function place(label: string) {
    choose(label);
    const drop = container.querySelector('[data-lesson-drop="first-day-sequel-balloon"]')!;
    act(() => drop.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  }
  function expectScene(asset: string, speaker: string, visibleWords?: string[]) {
    expect(forward.disabled).toBe(true);
    expect(forward.getAttribute("aria-label")).toBe("Concluir aula");
    expect(imagePath(container.querySelector(".fd1-scene")))
      .toBe(`/first-day-part-five/pc/quadra-desafio-${asset}.webp`);
    expect(container.querySelectorAll(".fd1-balloon .fd1-bubble-body")).toHaveLength(1);
    expect(container.querySelector(".fd1-balloon small")?.textContent).toBe(speaker);
    if (visibleWords) {
      expect(container.querySelectorAll(".fd-sequel-cloze i")).toHaveLength(1);
      expect([...container.querySelectorAll(".fd-sequel-cloze b")].map(word => word.textContent)).toEqual(visibleWords);
    }
  }

  expectFolio(32);
  const firstStory = container.querySelector("[data-picture-first]");
  expect(container.querySelector("#fd-page-title")?.textContent).toBe("Desafio na quadra");
  expect(container.querySelector(".fd1-caption")?.textContent).toBe("Imagine outras situações na quadra.");
  expect(firstStory?.firstElementChild?.classList.contains("fd-sequel-art-only")).toBe(true);
  expect(imagePath(firstStory)).toBe("/first-day-part-five/pc/quadra-desafio-outra-cesta.webp");
  expect(firstStory?.querySelector(".fd1-balloon")).toBeNull();
  expect([...firstStory!.querySelectorAll("[data-choice] button")].map(option => option.textContent))
    .toEqual(["Stay with us!", "Come with us!", "I need to leave."]);
  expect(forward.disabled).toBe(true);
  choose("Come with us!");
  expectScene("bola", "Léo", ["I can", "here."]);
  expectFolio(33);
  choose("leave");
  expectScene("bola", "Léo", ["I can", "here."]);
  expect(container.querySelector(".fd-sequel-feedback [role='status']")?.textContent).toBe("Tente outra opção.");
  expect(JSON.parse(localStorage.getItem(storage)!).attempts[pageId]).toEqual({ placed: [0], language: "en" });
  choose("stay");

  expectScene("caderno", "Rafael");
  expectFolio(34);
  expect(button("stay").disabled).toBe(false);
  for (const word of ["I", "need", "to", "stay", "now."]) place(word);
  choose("Conferir");
  expectScene("caderno", "Rafael");
  choose("Desfazer o último");
  choose("Desfazer o último");
  place("leave");
  expect(container.querySelector(".fd1-balloon .fd1-translation")?.textContent).toBe("Preciso ir embora…");
  place("now.");
  expect(container.querySelector(".fd1-balloon .fd1-translation")?.textContent).toBe("Preciso ir embora agora.");
  choose("Conferir");

  expectScene("chama-ana", "Léo", ["here!"]);
  expectFolio(35);
  choose("Come");
  expectScene("fica-rafael", "Léo", ["with us!"]);
  expectFolio(36);
  choose("Stay");
  expectFolio(36);
  expect(forward.disabled).toBe(false);
  expect(forward.querySelector(".fd1-challenge-next-unlock")).not.toBeNull();
  expect(imagePath(container.querySelector(".fd1-scene"))).toBe("/first-day-part-five/pc/quadra-desafio-fica-rafael.webp");
  expect(container.querySelector(".fd-sequel-exercise")).toBeNull();
  expect(container.querySelector(".fd-sequel-confirmation")?.textContent).toBe("Você completou a conversa!");
});

it("keeps the court answer silent until the learner solves the question", () => {
  localStorage.setItem(storage, JSON.stringify({
    pageId: "see-you-tomorrow-v2-challenge", sound: true, sequelActivityVersion: 2, partFiveChallengeVersion: 2,
  }));
  act(() => root.render(createElement(FirstDay)));

  const listen = container.querySelector<HTMLButtonElement>('button[aria-label="Ouvir esta página"]')!;
  act(() => listen.click());
  expect(play).toHaveBeenCalledExactlyOnceWith(["dub-p32-intro", "dub-p32-prompt"], undefined);
  const choices = [...container.querySelectorAll<HTMLButtonElement>("[data-choice] button")];
  play.mockClear();
  act(() => choices.find(button => button.textContent === "Stay with us!")!.click());
  expect(play).not.toHaveBeenCalled();
  act(() => choices.find(button => button.textContent === "Come with us!")!.click());
  expect(playScene).toHaveBeenCalledWith(["dub-p32-ana", "dub-p33-prompt"], true, true, false);
});

it.each([
  [23, "meeting", 0, "v2-rafael-combina", "Tomorrow at lunch?", "Amanhã, no almoço?"],
  [23, "meeting", 1, "v2-leo-confirma", "Right here.", "Aqui mesmo."],
  [24, "thanks", 0, "v2-rafael-agradece", "Thanks, man!", "Valeu, cara!"],
  [26, "bell", 0, "v2-rafael-despede", "I’m in!", "Tô dentro!"],
] as const)("assembles the new cafeteria line on folio %s in one balloon", (folio, id, frame, art, line, translation) => {
  const pageId = `see-you-tomorrow-v2-${id}`;
  localStorage.setItem(storage, JSON.stringify({
    pageId, sound: false, sequelActivityVersion: 2, partFiveStoryVersion: 1,
    counts: { [pageId]: frame }, frames: { [pageId]: frame },
  }));
  act(() => root.render(createElement(FirstDay)));

  expectFolio(folio);
  if (id === "thanks") {
    expect(container.querySelector(".fd1-caption")?.textContent).toContain("Léo empresta o gibi, e Rafael agradece pelo favor.");
    expect(container.querySelector(".fd1-tip")).toBeNull();
  }
  if (id === "bell") expect(container.querySelector(".fd1-caption")?.textContent).toContain("O sinal toca. Rafael se levanta.");
  const balloon = () => container.querySelector('[data-lesson-drop="first-day-sequel-balloon"]');
  for (const word of line.split(" ")) {
    const piece = container.querySelector<HTMLButtonElement>(".fd1-word-next")!;
    expect(piece.textContent).toBe(word);
    act(() => piece.click());
    act(() => balloon()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  }

  expect(container.querySelector(".fd1-scene img")?.getAttribute("src")).toContain(`/${art}.webp`);
  expect(container.querySelectorAll(".fd1-balloon [data-fd-dialogue-beat]")).toHaveLength(1);
  expect(container.querySelector(".fd1-balloon .fd1-spoken-line")?.textContent).toBe(line);
  expect(container.querySelector(".fd1-balloon .fd1-translation")?.textContent).toBe(translation);
  if (id === "thanks") {
    const tip = container.querySelector(".fd1-tip");
    expect(tip?.querySelector("h2")?.textContent).toBe("Outras formas de agradecer");
    expect([...tip!.querySelectorAll("[lang='en']")].map(phrase => phrase.textContent)).toEqual(["Thank you!", "Thanks a lot!"]);
    expect([...tip!.querySelectorAll("small")].map(phrase => phrase.textContent)).toEqual(["Obrigado!", "Muito obrigado!"]);
  }
});

it.each([false, true])("builds and keeps the Portuguese translation of the English dialogue with sound %s", sound => {
  localStorage.setItem(storage, JSON.stringify({ pageId: "ask-to-sit", sound }));
  act(() => root.render(createElement(FirstDay)));
  expect(container.querySelector(".fd1-language-preview")).toBeNull();
  expect(container.querySelector(".fd1-guidance")?.textContent).toBe("Arraste a peça destacada ou toque nela e depois no balão.");
  const forward = container.querySelector<HTMLButtonElement>(".fd1-nav > [data-lesson-button]")!;
  expect(forward.disabled).toBe(true);
  expect(forward.querySelector("#fd1-challenge-next-hint")?.textContent).toBe("Complete o balão");

  const expected = ["Oi!", "Oi!", "Oi! Posso…", "Oi! Posso sentar…", "Oi! Posso sentar aqui?"];
  for (const [index, translation] of expected.entries()) {
    const word = container.querySelector<HTMLButtonElement>(`[data-lesson-drag-source="word-${index}"]`)!;
    const balloon = container.querySelector('[data-lesson-drop="first-day-bubble"]')!;
    act(() => word.click());
    act(() => balloon.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(container.querySelector(".fd1-balloon .fd1-translation[lang='pt-BR']")?.textContent).toBe(translation);
    expect(forward.disabled).toBe(index < expected.length - 1);
  }
  expect(container.querySelector(".fd1-spoken-line[lang='en']")?.textContent).toBe("Hi, can I sit here?");
  if (sound) expect(playScene).toHaveBeenCalledWith(["learner-seat"], true, true, false);
  else expect(playScene).not.toHaveBeenCalled();
});

it("lets the learner advance immediately after turning back to a page already read", async () => {
  stubLoadedPageImages();
  vi.stubGlobal("Audio", class { pause() {} play() { return Promise.resolve(); } });
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("prefers-reduced-motion"), addEventListener() {}, removeEventListener() {} }));
  localStorage.setItem(storage, JSON.stringify({ pageId: "ask-to-sit", sound: true, counts: { "ask-to-sit": 4 }, readPages: [] }));
  const forward = () => container.querySelector<HTMLButtonElement>(".fd1-nav > [data-lesson-button]")!;
  const saved = () => JSON.parse(localStorage.getItem(storage)!);
  gate = "playing";
  await act(async () => root.render(createElement(FirstDay)));
  Object.assign(container.querySelector("dialog.fd-menu")!, { close: vi.fn() });
  expectFolio(1);
  expect(forward().disabled).toBe(true);
  expect(forward().dataset.fdNextAudio).toBe("playing");

  gate = null;
  act(() => root.render(createElement(FirstDay)));
  expect(forward().disabled).toBe(true);
  expect(forward().querySelector("#fd1-challenge-next-hint")?.textContent).toBe("Complete o balão");
  const word = container.querySelector<HTMLButtonElement>('[data-lesson-drag-source="word-4"]')!;
  const balloon = container.querySelector('[data-lesson-drop="first-day-bubble"]')!;
  act(() => word.click());
  gate = "playing";
  act(() => balloon.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  expect(playScene).toHaveBeenLastCalledWith(["learner-seat"], true, true, false);
  expect(forward().disabled).toBe(true);
  expect(forward().dataset.fdNextAudio).toBe("playing");
  expect(saved().readPages).toEqual([]);

  gate = null;
  act(() => root.render(createElement(FirstDay)));
  expect(forward().disabled).toBe(false);
  gate = "playing";
  await act(async () => forward().click());
  expectFolio(2);
  expect(forward().disabled).toBe(true);
  expect(forward().dataset.fdNextAudio).toBe("playing");
  expect(saved().readPages).toEqual(["ask-to-sit"]);

  await act(async () => container.querySelector<HTMLButtonElement>(".fd1-nav > .lo-secondary")!.click());
  expectFolio(1);
  expect(playScene).toHaveBeenLastCalledWith(["lunchtime-pt", "empty-chair-pt", "learner-seat"], false, false, false);
  expect(forward().disabled).toBe(false);
  expect(forward().dataset.fdNextAudio).toBeUndefined();
  expect(saved().readPages).toEqual(["ask-to-sit"]);

  await act(async () => forward().click());
  expectFolio(2);
  expect(forward().disabled).toBe(true);
  expect(forward().dataset.fdNextAudio).toBe("playing");
});

it.each(["playing", "resume"] as const)("lets the owner toggle the speech countdown (%s) and activity lock together", async audioGate => {
  stubLoadedPageImages();
  vi.stubGlobal("Audio", class { pause() {} play() { return Promise.resolve(); } });
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("prefers-reduced-motion"), addEventListener() {}, removeEventListener() {} }));
  localStorage.setItem(storage, JSON.stringify({ pageId: "ask-to-sit", sound: true, counts: { "ask-to-sit": 4 }, readPages: [] }));
  gate = audioGate;
  await act(async () => root.render(createElement(FirstDay, { canUseDevMode: true })));
  const menu = container.querySelector<HTMLDialogElement>("dialog.fd-menu")!;
  menu.showModal = () => { menu.open = true; };
  menu.close = () => { menu.open = false; };
  const forward = () => container.querySelector<HTMLButtonElement>(".fd1-nav > [data-lesson-button]")!;
  const mode = () => menu.querySelector<HTMLButtonElement>('[aria-label="Modo dev"]')!;
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Abrir percurso da aula"]')!.click());
  expect(mode().getAttribute("aria-pressed")).toBe("false");
  expect(forward().dataset.fdNextAudio).toBe(audioGate);
  act(() => mode().click());
  expect(mode().getAttribute("aria-pressed")).toBe("true");
  expect(forward().querySelector(".fd1-next-audio-film")).toBeNull();
  expect(forward().disabled).toBe(false);
  expect(forward().getAttribute("aria-label")).toBe("Pular atividade");
  expect(forward().querySelector("#fd1-challenge-next-hint")).toBeNull();
  act(() => mode().click());
  expect(forward().dataset.fdNextAudio).toBe(audioGate);
  gate = null;
  await act(async () => root.render(createElement(FirstDay, { canUseDevMode: true })));
  expect(forward().disabled).toBe(true);
  expect(forward().querySelector("#fd1-challenge-next-hint")?.textContent).toBe("Complete o balão");
  act(() => mode().click());
  await act(async () => menu.querySelector<HTMLButtonElement>('[aria-label="Fechar menu"]')!.click());

  const word = container.querySelector<HTMLButtonElement>('[data-lesson-drag-source="word-4"]')!;
  const balloon = container.querySelector('[data-lesson-drop="first-day-bubble"]')!;
  act(() => word.click());
  act(() => balloon.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  expect(playScene).toHaveBeenLastCalledWith(["learner-seat"], true, true, false);
  expect(forward().disabled).toBe(false);
  await act(async () => forward().click());
  expectFolio(2);
  expect(forward().dataset.fdNextAudio).toBeUndefined();
});

describe("First Day developer navigation", () => {
  const forward = () => container.querySelector<HTMLButtonElement>(".fd1-nav > [data-lesson-button]")!;

  async function openPercurso() {
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Abrir percurso da aula"]')!.click());
  }

  async function startDevMode(pageId?: string) {
    const position = pages.findIndex(page => page.id === pageId) + 1;
    const saved = encodeFirstDayProgress({ ...initialFirstDayProgress, sound: false, tutorialSeen: position > 0, position });
    localStorage.setItem(storage, saved);
    await act(async () => root.render(createElement(FirstDay, { canUseDevMode: true })));
    const menu = container.querySelector<HTMLDialogElement>("dialog.fd-menu")!;
    menu.showModal = () => { menu.open = true; };
    menu.close = () => { menu.open = false; };
    if (pageId) expect(forward().disabled).toBe(true);
    await openPercurso();
    act(() => menu.querySelector<HTMLButtonElement>('[aria-label="Modo dev"]')!.click());
    await act(async () => menu.querySelector<HTMLButtonElement>('[aria-label="Fechar menu"]')!.click());
    return { menu, saved };
  }

  beforeEach(() => {
    stubLoadedPageImages();
    vi.stubGlobal("scrollTo", vi.fn());
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("prefers-reduced-motion"), addEventListener() {}, removeEventListener() {} }));
  });

  it.each([["ask-to-sit", 2], ["the-comic-1", 9]] as const)("skips the unfinished balloon in %s without saving answers", async (pageId, nextFolio) => {
    const { saved } = await startDevMode(pageId);
    expect(forward().getAttribute("aria-label")).toBe("Pular atividade");
    expect(forward().disabled).toBe(false);
    expect(forward().querySelector(".fd1-challenge-next-film")).toBeNull();
    await act(async () => forward().click());
    expectFolio(nextFolio);
    expect(localStorage.getItem(storage)).toBe(saved);
  });

  it("advances to the next scene within the sequel without solving either balloon", async () => {
    const { saved } = await startDevMode("meet-leo-v2-greetings");
    expect(container.textContent).toContain("Cumprimente o Léo.");
    expect(forward().getAttribute("aria-label")).toBe("Pular atividade");
    await act(async () => forward().click());
    expect(container.textContent).toContain("Monte a resposta do Léo.");
    expect(forward().disabled).toBe(false);
    await act(async () => forward().click());
    expectFolio(15);
    expect(localStorage.getItem(storage)).toBe(saved);
  });

  it("skips the lookup and assembly in the prologue without marking it complete", async () => {
    const { saved } = await startDevMode();
    await act(async () => container.querySelector<HTMLButtonElement>(".fd-cover-nav button[data-lesson-button]")!.click());
    for (const step of ["intro", "drag", "language", "arrival"]) {
      expect(container.querySelector(".fd-tutorial")?.getAttribute("data-step")).toBe(step);
      const next = container.querySelector<HTMLButtonElement>(".fd-tutorial-footer button")!;
      expect(next.disabled).toBe(false);
      if (step === "intro" || step === "drag") expect(next.textContent?.trim()).toBe("Pular atividade");
      await act(async () => next.click());
    }
    expectFolio(1);
    expect(forward().disabled).toBe(false);
    expect(localStorage.getItem(storage)).toBe(saved);
  });

  it("skips a challenge and opens the next part as a preview", async () => {
    const { menu, saved } = await startDevMode("close-the-door");
    expect(forward().getAttribute("aria-label")).toBe("Pular desafio");
    expect(forward().disabled).toBe(false);
    expect(forward().querySelector(".fd1-challenge-next-film")).toBeNull();
    await act(async () => forward().click());
    expect(container.querySelector("#fd-chapter-title")?.textContent).toBe("O desenho no gibi");
    expect(localStorage.getItem(storage)).toBe(saved);

    await openPercurso();
    const resume = [...menu.querySelectorAll("button")].find(button => button.textContent === "Retomar minha leitura")!;
    await act(async () => resume.click());
    expectFolio(7);
    expect(localStorage.getItem(storage)).toBe(saved);
  });

  it("lets the owner preview the second comic round without answering the first", async () => {
    const { saved } = await startDevMode("the-comic-5");
    expect(forward().getAttribute("aria-label")).toBe("Pular pergunta");
    await act(async () => forward().click());
    expect(container.textContent).toContain("O que a Ana responde?");
    expect(forward().getAttribute("aria-label")).toBe("Pular desafio");
    expect(localStorage.getItem(storage)).toBe(saved);
  });

  it("advances through all five court questions without saving answers or completion", async () => {
    const { saved } = await startDevMode("see-you-tomorrow-v2-challenge");
    for (let folio = 32; folio <= 36; folio++) {
      expectFolio(folio);
      expect(forward().disabled).toBe(false);
      await act(async () => forward().click());
    }
    expect(container.querySelector("#fd-chapter-title")?.textContent).toBe("Aula concluída!");
    expect(localStorage.getItem(storage)).toBe(saved);
  });
});

it.each([false, true])("replays the assembled introduction and skips the speech gate after course completion (%s)", async demoCompleted => {
  localStorage.setItem(storage, JSON.stringify({
    pageId: "meet-ana", sound: true, counts: { "meet-ana": 5 }, readPages: [], demoCompleted,
  }));
  gate = "playing";
  await act(async () => root.render(createElement(FirstDay)));
  expect(playScene).toHaveBeenCalledWith(["rafael-sits-pt", "rafael-intro"], !demoCompleted, false, false);
  const forward = container.querySelector<HTMLButtonElement>(".fd1-nav > [data-lesson-button]")!;
  expect(forward.disabled).toBe(!demoCompleted);
  expect(Boolean(forward.querySelector(".fd1-next-audio-film progress"))).toBe(!demoCompleted);
  if (!demoCompleted) {
    gate = null;
    act(() => root.render(createElement(FirstDay)));
    expect(forward.disabled).toBe(false);
  }
});

it("keeps the borrowing hints while the learner assembles, undoes and confirms the new request", () => {
  localStorage.setItem(storage, JSON.stringify({ pageId: "borrow-comic-v2-challenge", sound: false }));
  act(() => root.render(createElement(FirstDay)));

  const hints = () => [...container.querySelectorAll(".fd-sequel-prefilled")].map(word => word.textContent);
  const button = (label: string) => [...container.querySelectorAll<HTMLButtonElement>("button")]
    .find(item => (item.getAttribute("aria-label") ?? item.textContent) === label)!;
  function place(word: string) {
    act(() => button(word).click());
    const balloon = container.querySelector('[data-lesson-drop="first-day-sequel-balloon"]')!;
    act(() => balloon.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  }

  expect(hints()).toEqual(["Would", "your"]);
  expect(container.querySelectorAll("[data-lesson-drag-source]")).toHaveLength(6);
  expect(button("Desfazer o último").disabled).toBe(true);
  place("you");
  expect(container.querySelector(".fd1-translation")?.textContent).toBe("Você…");
  act(() => button("Desfazer o último").click());
  expect(hints()).toEqual(["Would", "your"]);
  expect(button("Desfazer o último").disabled).toBe(true);

  for (const word of ["you", "lend", "me", "comic", "today,", "Leo?"]) place(word);
  expect(container.querySelector(".fd1-translation")?.textContent).toBe("Você me emprestaria seu gibi hoje, Léo?");
  expect(button("Ir para a Parte 5").disabled).toBe(true);
  act(() => button("Conferir").click());
  expect(button("Ir para a Parte 5").disabled).toBe(false);
});

it.each([
  [25, "invite", "v2-ana-concorda", "Ana", "Basketball after class?", "Basquete depois da aula?", "Ana chama os dois pra jogar depois da aula."],
  [27, "goodbye", "cafeteria-ate-amanha", "Rafael", "See you after class!", "Até depois da aula!", "Na porta, Rafael confirma que vai ver os amigos quando a aula acabar."],
  [28, "wave", "v2-ana-leo-acenam", "Ana e Léo", "See you!", "Até mais!", "Ana e Léo acenam juntos. Eles ainda vão se ver hoje."],
  [29, "exit", "v2-rafael-sai", null, null, null, "Rafael volta pra aula com o gibi."],
] as const)("shows the narrated cafeteria panel %s before the court", (folio, id, art, speaker, line, translation, caption) => {
  const pageId = `see-you-tomorrow-v2-${id}`;
  localStorage.setItem(storage, JSON.stringify({
    pageId, sound: false, sequelActivityVersion: 2, partFiveStoryVersion: 1,
  }));
  act(() => root.render(createElement(FirstDay)));

  expectFolio(folio);
  expect(container.querySelector(".fd1-scene img")?.getAttribute("src")).toContain(`/${art}.webp`);
  expect(container.querySelectorAll(".fd1-balloon [data-fd-dialogue-beat]")).toHaveLength(speaker ? 1 : 0);
  expect(container.querySelector(".fd1-balloon small")?.textContent ?? null).toBe(speaker);
  expect(container.querySelector(".fd1-balloon .fd1-spoken-line")?.textContent ?? null).toBe(line);
  expect(container.querySelector(".fd1-balloon .fd1-translation")?.textContent ?? null).toBe(translation);
  expect(container.querySelector(".fd-sequel-exercise")).toBeNull();
  expect(container.querySelector(".fd1-caption p")?.textContent).toBe(caption);
  const next = [...container.querySelectorAll<HTMLButtonElement>(".fd1-nav button")].find(button => button.textContent === "Próxima");
  expect(next?.disabled).toBe(false);
});

it("shows the ending in Portuguese and records completion before returning to the catalog", () => {
  const pageId = "see-you-tomorrow-v2-challenge";
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("prefers-reduced-motion"), addEventListener() {}, removeEventListener() {} }));
  localStorage.setItem(storage, JSON.stringify({
    pageId, sound: false, sequelActivityVersion: 2, partFiveChallengeVersion: 2, counts: { [pageId]: 5 },
  }));
  act(() => root.render(createElement(FirstDay)));
  Object.assign(container.querySelector("dialog.fd-menu")!, { close: vi.fn() });
  const finish = [...container.querySelectorAll("button")].find(button => button.textContent === "Concluir aula")!;
  act(() => finish.click());

  const ending = container.querySelector("#fd-chapter-title");
  expect(ending?.textContent).toBe("Aula concluída!");
  expect(ending?.getAttribute("lang")).toBe("pt-BR");
  expect(container.querySelector(".fd-ending-exit")?.getAttribute("href")).toBe("/dashboard");
  expect(JSON.parse(localStorage.getItem(storage)!)).toMatchObject({ lessonFinished: true, demoCompleted: true });
});

it("opens a catalog review on the cover and keeps the completed demo", () => {
  const pageId = "see-you-tomorrow-v2-challenge";
  const counts = { "ask-to-sit": 5, [pageId]: 5 };
  localStorage.setItem(storage, JSON.stringify({ pageId, sound: false, sequelActivityVersion: 2, partFiveChallengeVersion: 2, counts, lessonFinished: true }));
  const previousUrl = window.location.href;
  window.history.replaceState({ preview: true }, "", "/first-day?rever=1&local=1");
  try {
    act(() => root.render(createElement(FirstDay)));
    expect(container.querySelector("main")?.getAttribute("data-first-day-page")).toBe("cover");
    expect(window.location.search).toBe("?local=1");
    expect(window.history.state).toEqual({ preview: true });
    const saved = JSON.parse(localStorage.getItem(storage)!);
    expect(saved).toMatchObject({ pageId: null, demoCompleted: true, counts });
    expect(saved.lessonFinished).toBeUndefined();
  } finally {
    window.history.replaceState(null, "", previousUrl);
  }
});
