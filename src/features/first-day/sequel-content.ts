import type { StoryTip } from "./content";
import type { Bilingual, ComicExample, PartTwoArt, RulePiece } from "./part-two-content";

export type SequelPanel = {
  art: PartTwoArt;
  line?: Bilingual & { speaker: string };
  activity?: SequelExercise;
  portraitFocus?: "left" | "right";
};

export type SequelExercise = {
  instruction: string;
  bank: Record<"pt" | "en", readonly string[]>;
  solution: Record<"pt" | "en", readonly number[]>;
  prefilled?: Record<"pt" | "en", readonly number[]>;
  scene?: { art: PartTwoArt; speaker: string };
  cloze?: { before?: string; after: string };
  pictureFirst?: true;
  mode: "choose" | "assemble";
};

type SequelPageInfo = {
  edition: "sequel";
  part: 3 | 4 | 5;
  partTitle: string;
  id: string;
  title: string;
  caption: string;
};

export type SequelPage = SequelPageInfo & (
  | { kind: "História"; panels: readonly SequelPanel[]; tip?: StoryTip }
  | { kind: "Tirinha"; panels: readonly [ComicExample, ComicExample, ComicExample] }
  | { kind: "Explicação"; pieces?: readonly RulePiece[]; vocabularyLabel?: string; examples: readonly (ComicExample & { explanation?: string })[] }
  | { kind: "Desafio"; art: PartTwoArt; exercises: readonly SequelExercise[]; closing?: readonly SequelPanel[]; confirmation: string }
);

export type SequelStep = { exercise: SequelExercise; panelIndex?: number };

function dialogueSteps(panels: readonly SequelPanel[]): SequelStep[] {
  return panels.flatMap(({ activity }, panelIndex) => activity ? [{ exercise: activity, panelIndex }] : []);
}

export function getSequelSteps(page: SequelPage): readonly SequelStep[] {
  switch (page.kind) {
    case "História": return dialogueSteps(page.panels);
    case "Desafio": {
      const steps = page.exercises.map(exercise => ({ exercise, panelIndex: page.closing ? 0 : undefined }));
      return page.closing ? [...steps, ...dialogueSteps(page.closing)] : steps;
    }
    default: return [];
  }
}

export function currentSequelExercise(page: SequelPage, completed: number) {
  return getSequelSteps(page)[completed]?.exercise;
}

function guidedLine(speaker: "Léo" | "Rafael" | "Ana e Léo", en: readonly string[], pt: readonly string[],
  instruction: string): Pick<SequelPanel, "line" | "activity"> {
  const bank = { en: [...en].reverse(), pt: [...pt].reverse() };
  const solution = {
    en: en.map((_, index) => en.length - 1 - index),
    pt: pt.map((_, index) => pt.length - 1 - index),
  };
  return {
    line: { speaker, en: en.join(" "), pt: pt.join(" ") },
    activity: { mode: "assemble", instruction, bank, solution },
  };
}

const artFolders = { 3: "three", 4: "four", 5: "five" } as const;

function sequelArt(part: keyof typeof artFolders, file: string, alt: string): PartTwoArt {
  const folder = `/first-day-part-${artFolders[part]}`;
  return {
    image: { src: `${folder}/pc/${file}.webp`, width: 1280, height: 720, alt },
    portraitImage: { src: `${folder}/celular/${file}.webp`, width: 768, height: 1152, alt },
  };
}

function studyArt(part: keyof typeof artFolders, file: string, alt: string, hasPortrait = false): PartTwoArt {
  const folder = `/first-day-part-${artFolders[part]}`;
  const image = { src: `${folder}/pc/${file}.webp`, width: 1280, height: 960, alt };
  const portraitImage = hasPortrait
    ? { src: `${folder}/celular/${file}.webp`, width: 900, height: 1350, alt }
    : image;
  return { image, portraitImage };
}

const arrivingLeo = sequelArt(3, "v2-leo-chega", "Léo chega à mesa e fala com Ana, que está com o gibi.");
const anaIntroducing = sequelArt(3, "v2-ana-apresenta", "Ana apresenta Rafael ao Léo com um gesto de mão.");
const rafaelGreeting = sequelArt(3, "v2-rafael-cumprimenta", "Rafael olha para Léo e o cumprimenta.");
const leoGreeting = sequelArt(3, "v2-leo-retribui", "Léo olha para Rafael e retribui o cumprimento.");

const anaExplaining = sequelArt(4, "v2-ana-explica", "Ana indica o gibi sobre a mesa enquanto conta a Rafael que Léo o emprestou.");
const rafaelAsking = sequelArt(4, "v2-rafael-pede", "Rafael olha para Léo e faz um gesto discreto na direção do gibi que quer pegar emprestado.");
const leoLending = sequelArt(4, "v2-leo-empresta", "Léo entrega o gibi a Rafael enquanto Ana observa.");

const rafaelSuggesting = sequelArt(5, "v2-rafael-combina", "Rafael aponta para a bandeja do almoço e olha para Léo, com o gibi na outra mão.");
const leoConfirming = sequelArt(5, "v2-leo-confirma", "Léo aponta para a mesa da cafeteria onde vão se encontrar.");
const rafaelThanking = sequelArt(5, "v2-rafael-agradece", "Rafael agradece a Léo com um sorriso e o gibi junto de si.");
const anaInviting = sequelArt(5, "v2-ana-concorda", "Ana sorri e convida Rafael e Léo para jogar basquete depois da aula.");
const rafaelSayingGoodbye = sequelArt(5, "v2-rafael-despede", "Rafael se levanta com o gibi na mão e se volta para os colegas.");
const friendsWaving = sequelArt(5, "v2-ana-leo-acenam", "Ana e Léo acenam para Rafael da mesa.");
const rafaelLeaving = sequelArt(5, "v2-rafael-sai", "Rafael sai da cafeteria levando o gibi emprestado.");
const anotherHoopChallenge = sequelArt(5, "quadra-desafio-outra-cesta", "Ana e Léo vão para a outra cesta e chamam Rafael para jogar junto.");
const stayChallenge = studyArt(5, "quadra-desafio-fica-rafael", "Ana está perto do Léo. Rafael pega a mochila e Léo pede que ele fique.", true);
const greeting = { en: "Hello, Leo! Nice to meet you.", pt: "Olá, Léo! Prazer em te conhecer." };
const takeComic = { en: "You can take it.", pt: "Você pode levar." };
const takeTray = { en: "Can you take it?", pt: "Você pode levar?" };
const takeCup = { en: "Can I take it?", pt: "Posso levar?" };
const blank = "";
const meetLeo = { edition: "sequel", part: 3, partTitle: "Conhecendo Léo" } as const;
const borrowComic = { edition: "sequel", part: 4, partTitle: "O gibi emprestado" } as const;
const seeYouTomorrow = { edition: "sequel", part: 5, partTitle: "Da mesa pra quadra" } as const;

export const sequelPages: readonly SequelPage[] = [
  {
    ...meetLeo, id: "meet-leo-v2-arrival", kind: "História", title: "Léo chega à mesa",
    caption: "Léo se aproxima da mesa.",
    panels: [
      { art: arrivingLeo, ...guidedLine("Léo",
        ["Hi, Ana!", "I see you finished", "the comic.", "Did you like it?"],
        ["Olá, Ana!", "Vi que você já", "terminou o gibi.", "Gostou?"],
        "Monte a pergunta do Léo para a Ana.") },
      { art: anaIntroducing, portraitFocus: "left", line: { speaker: "Ana", en: "I loved it! Oh, Leo, this is Rafael, our new classmate.",
        pt: "Adorei! Ah, Léo, esse é o Rafael, nosso colega novo." } },
    ],
  },
  {
    ...meetLeo, id: "meet-leo-v2-greetings", kind: "História", title: "Rafael e Léo se apresentam",
    caption: blank,
    panels: [
      { art: rafaelGreeting, portraitFocus: "right", line: { speaker: "Rafael", ...greeting },
        activity: {
          mode: "assemble", instruction: "Cumprimente o Léo.",
          bank: { en: ["Nice to meet you.", "Hello, Leo!"], pt: ["Prazer em te conhecer.", "Olá, Léo!"] },
          solution: { en: [1, 0], pt: [1, 0] },
        } },
      { art: leoGreeting, ...guidedLine("Léo",
        ["Nice to meet you, Rafael!", "Do you like", "comics too?"],
        ["Prazer em te conhecer, Rafael!", "Você também", "gosta de gibi?"],
        "Monte a resposta do Léo.") },
    ],
  },
  {
    ...meetLeo, id: "meet-leo-v2-strip", kind: "Tirinha", title: "Apresentações",
    caption: "Você pode apresentar alguém com “This is…” ou “Meet…”. Veja como a Ana apresenta Rafael e Léo.",
    panels: [
      {
        context: "Ana apresenta Rafael", line: { en: "This is Rafael.", pt: "Esse é o Rafael." },
        focus: "This is",
        narrator: "Ana olha para Léo e indica Rafael.",
        art: studyArt(3, "tirinha-this-is-rafael", "Ana olha para Léo e indica Rafael à mesa da cafeteria."),
      },
      {
        context: "Ana apresenta Léo", line: { en: "Rafael, this is Leo.", pt: "Rafael, esse é o Léo." },
        focus: "this is",
        narrator: "Agora Ana fala com Rafael e apresenta Léo.",
        art: studyArt(3, "tirinha-this-is-leo", "Ana olha para Rafael e indica Léo à mesa da cafeteria."),
      },
      {
        context: "Ana usa “Meet”", line: { en: "Leo, meet Rafael.", pt: "Léo, conheça o Rafael." },
        focus: "meet",
        narrator: "Ana convida Léo a conhecer Rafael.",
        art: studyArt(3, "tirinha-meet-rafael", "Ana fala com Léo. Rafael sorri e leva a mão ao peito."),
      },
    ],
  },
  {
    ...meetLeo, id: "meet-leo-v2-explanation", kind: "Explicação", title: "Quem está sendo apresentado?",
    caption: "“This” indica alguém que está perto, como “esse” ou “essa”.\nAna usa “This is” antes do nome para apresentar a pessoa.",
    pieces: [
      { token: "This", meaning: "indica a pessoa" },
      { token: "is", meaning: "é" },
      { token: "Rafael / Leo", meaning: "quem é apresentado" },
    ],
    examples: [
      {
        context: "Com “This is”", line: { en: "Leo, this is Rafael.", pt: "Léo, esse é o Rafael." },
        art: studyArt(3, "explicacao-this-is-rafael", "Ana se volta para Léo e indica Rafael, que está ao lado dela."),
        explanation: "Ana chama Léo antes da vírgula. Depois, diz “this is Rafael” para apresentar Rafael.",
      },
      {
        context: "Com “Meet”", line: { en: "Rafael, meet Leo.", pt: "Rafael, conheça o Léo." },
        art: studyArt(3, "explicacao-meet-leo", "Ana chama a atenção de Rafael e indica Léo com a mão."),
        explanation: "Ana chama Rafael e usa “meet Leo” para convidá-lo a conhecer Léo.",
      },
    ],
  },
  {
    ...meetLeo, id: "meet-leo-v2-challenge", kind: "Desafio", title: "Cumprimente o Léo",
    caption: blank, art: rafaelGreeting,
    exercises: [{
      mode: "choose",
      instruction: "Ana acabou de apresentar vocês. O que você diz ao Léo?",
      bank: { en: ["I loved it!", "Nice to meet you.", "Do you like comics too?"],
        pt: ["Adorei!", "Prazer em te conhecer.", "Você também gosta de gibi?"] },
      solution: { en: [1], pt: [1] },
    }],
    confirmation: "Boa! Você cumprimentou o Léo na hora certa.",
  },
  {
    ...borrowComic, id: "borrow-comic-v2-request", kind: "História", title: "De quem é o gibi?",
    caption: blank,
    panels: [
      { art: anaExplaining, portraitFocus: "left", line: { speaker: "Ana",
        en: "Oh, Rafael, this is actually Leo’s comic. He lent it to me. He loves comics and has a huge collection.",
        pt: "Ah, Rafael, esse gibi é do Léo, na verdade. Foi ele que me emprestou. Ele adora gibis e tem uma coleção enorme." } },
      { art: rafaelAsking, portraitFocus: "right", line: { speaker: "Rafael", en: "Wow, really? Leo, would you lend me this one?",
        pt: "Uau, sério? Léo, você me emprestaria esse?" },
        activity: {
          mode: "assemble", instruction: "Peça o gibi emprestado ao Léo.",
          bank: { en: ["this one?", "you", "Would", "lend me"], pt: ["esse?", "me emprestaria", "Você"] },
          solution: { en: [2, 1, 3, 0], pt: [2, 1, 0] },
        } },
    ],
  },
  {
    ...borrowComic, id: "borrow-comic-v2-lending", kind: "História", title: "Léo entrega o gibi",
    caption: blank,
    panels: [{ art: leoLending, ...guidedLine("Léo",
      ["Sure, man!", "You can take this one today.", "And if you want,", "I can bring the new issue", "tomorrow, too."],
      ["Claro, cara!", "Pode levar esse hoje.", "E, se quiser,", "amanhã eu trago", "a edição nova também."],
      "Monte a oferta do Léo.") }],
  },
  {
    ...borrowComic, id: "borrow-comic-v2-strip", kind: "Tirinha", title: "Take",
    caption: "“Take” quer dizer “levar”. Veja quem leva.",
    panels: [
      { line: takeComic, focus: "take", narrator: "Léo oferece o gibi a Rafael.",
        art: studyArt(4, "take-tirinha-gibi", "Léo oferece o gibi a Rafael.") },
      { line: takeTray, focus: "take", narrator: "Léo pede ajuda com a bandeja.",
        art: studyArt(4, "take-tirinha-bandeja", "Léo pede que Ana leve a bandeja.") },
      { line: takeCup, focus: "take", narrator: "Léo pergunta se pode levar o copo.",
        art: studyArt(4, "take-tirinha-copo", "Léo pergunta se pode levar o copo.") },
    ],
  },
  {
    ...borrowComic, id: "borrow-comic-v2-explanation", kind: "Explicação", title: "O que muda antes de “take”?",
    caption: "Aqui, “take” quer dizer “levar”.\nUse esse verbo quando alguém pega algo para levar a outro lugar, como o gibi, a bandeja ou o copo.",
    pieces: [
      { token: "You can / Can you / Can I", meaning: "como começa" },
      { token: "take", meaning: "levar" },
      { token: "it / the tray", meaning: "o que se leva" },
    ],
    examples: [
      {
        line: takeComic, focus: "You can",
        art: studyArt(4, "take-explicacao-gibi", "Léo diz a Rafael que pode levar o gibi."),
        explanation: "Em “you can”, Léo diz ao Rafael que ele pode levar o gibi.",
      },
      {
        line: takeTray, focus: "Can you",
        art: studyArt(4, "take-explicacao-bandeja", "Léo pergunta a Ana se ela pode levar a bandeja."),
        explanation: "Troque “you can” por “can you”. Agora Léo pergunta se a Ana pode levar a bandeja.",
      },
      {
        line: takeCup, focus: "Can I",
        art: studyArt(4, "take-explicacao-copo", "Léo pede permissão para levar o copo."),
        explanation: "Troque “you” (você) por “I” (eu). Agora Léo pergunta se ele mesmo pode levar o copo.",
      },
    ],
  },
  {
    ...borrowComic, id: "borrow-comic-v2-challenge", kind: "Desafio", title: "Monte o pedido",
    caption: blank, art: rafaelAsking,
    exercises: [{
      mode: "assemble",
      instruction: "Peça ao Léo para te emprestar o gibi hoje.",
      bank: { en: ["comic", "you", "today,", "Would", "Leo?", "me", "lend", "your"],
        pt: ["gibi", "emprestaria", "Léo?", "Você", "hoje,", "seu", "me"] },
      solution: { en: [3, 1, 6, 5, 7, 0, 2, 4], pt: [3, 6, 1, 5, 0, 4, 2] },
      prefilled: { en: [0, 4], pt: [0, 3] },
    }],
    confirmation: "Boa! Você pediu o gibi emprestado.",
  },
  {
    ...seeYouTomorrow, id: "see-you-tomorrow-v2-meeting", kind: "História", title: "A edição nova",
    caption: "Léo vai trazer a edição nova amanhã.",
    panels: [
      { art: rafaelSuggesting, portraitFocus: "right", ...guidedLine("Rafael",
        ["Tomorrow", "at", "lunch?"], ["Amanhã,", "no", "almoço?"],
        "Pergunte se vocês vão se ver amanhã no almoço.") },
      { art: leoConfirming, ...guidedLine("Léo",
        ["Right", "here."], ["Aqui", "mesmo."],
        "Monte a fala do Léo para confirmar o lugar.") },
    ],
  },
  {
    ...seeYouTomorrow, id: "see-you-tomorrow-v2-thanks", kind: "História", title: "Agradeça ao Léo",
    caption: "Léo empresta o gibi, e Rafael agradece pelo favor.",
    panels: [{ art: rafaelThanking, portraitFocus: "right", ...guidedLine("Rafael",
      ["Thanks,", "man!"], ["Valeu,", "cara!"],
      "Agradeça ao Léo.") }],
    tip: {
      title: "Outras formas de agradecer",
      phrases: [{ line: "Thank you!", translation: "Obrigado!" }, { line: "Thanks a lot!", translation: "Muito obrigado!" }],
    },
  },
  {
    ...seeYouTomorrow, id: "see-you-tomorrow-v2-invite", kind: "História", title: "Convite pra jogar",
    caption: "Ana chama os dois pra jogar depois da aula.",
    panels: [{
      art: anaInviting, portraitFocus: "left", line: { speaker: "Ana", en: "Basketball after class?", pt: "Basquete depois da aula?" },
    }],
  },
  {
    ...seeYouTomorrow, id: "see-you-tomorrow-v2-bell", kind: "História", title: "Hora de ir",
    caption: "O sinal toca. Rafael se levanta.",
    panels: [{
      art: rafaelSayingGoodbye,
      ...guidedLine("Rafael", ["I’m", "in!"], ["Tô", "dentro!"],
        "Aceite o convite da Ana."),
    }],
  },
  {
    ...seeYouTomorrow, id: "see-you-tomorrow-v2-goodbye", kind: "História", title: "Até depois da aula",
    caption: "Na porta, Rafael confirma que vai ver os amigos quando a aula acabar.",
    panels: [{
      art: studyArt(5, "cafeteria-ate-amanha", "Rafael se despede de Ana e Léo na cafeteria."),
      line: { speaker: "Rafael", en: "See you after class!", pt: "Até depois da aula!" },
    }],
  },
  {
    ...seeYouTomorrow, id: "see-you-tomorrow-v2-wave", kind: "História", title: "Até mais",
    caption: "Ana e Léo acenam juntos. Eles ainda vão se ver hoje.",
    panels: [{ art: friendsWaving, line: { speaker: "Ana e Léo", en: "See you!", pt: "Até mais!" } }],
  },
  {
    ...seeYouTomorrow, id: "see-you-tomorrow-v2-exit", kind: "História", title: "Rafael sai",
    caption: "Rafael volta pra aula com o gibi.",
    panels: [{ art: rafaelLeaving }],
  },
  {
    ...seeYouTomorrow, id: "see-you-tomorrow-v2-strip", kind: "Tirinha", title: "Depois da aula",
    caption: "Depois da aula, Rafael, Ana e Léo se encontram na quadra pra jogar basquete.",
    panels: [
      {
        line: { en: "Come play with us!", pt: "Vem jogar com a gente!" }, focus: "Come",
        narrator: "Rafael chama Ana pra jogar com eles.",
        art: studyArt(5, "quadra-tirinha-come", "Rafael e Léo jogam basquete. Rafael chama Ana para jogar com eles."),
      },
      {
        line: { en: "I can stay for one more game.", pt: "Posso ficar pra mais uma partida." }, focus: "stay",
        narrator: "A partida acaba. Rafael ainda tem tempo pra mais uma.",
        art: studyArt(5, "quadra-tirinha-stay", "No fim da partida, Léo ergue a bola e Rafael diz que pode ficar para mais uma."),
      },
      {
        line: { en: "I have to leave now.", pt: "Tenho que ir embora agora." }, focus: "leave",
        narrator: "Depois da última cesta, Rafael olha o relógio. É hora de pegar o ônibus.",
        art: studyArt(5, "quadra-tirinha-leave", "Depois da última cesta, Rafael olha o relógio. Ele precisa sair para pegar o ônibus."),
      },
    ],
  },
  {
    ...seeYouTomorrow, id: "see-you-tomorrow-v2-explanation", kind: "Explicação", title: "Vir, ficar e ir embora",
    caption: "Quando Ana diz “Come here!”, ela chama alguém pra perto. Na quadra, veja o que muda quando ela usa “stay” ou “leave”.",
    vocabularyLabel: "Verbos e significados",
    pieces: [
      { token: "come", meaning: "vir pra perto" },
      { token: "stay", meaning: "continuar no lugar" },
      { token: "leave", meaning: "sair do lugar" },
    ],
    examples: [
      {
        line: { en: "Come here!", pt: "Vem aqui!" }, focus: "Come",
        explanation: "Ana usa “come” porque quer que Rafael vá até onde ela está.",
        art: studyArt(5, "quadra-explicacao-come", "Ana está perto de uma marca na quadra e chama Rafael do outro lado."),
      },
      {
        line: { en: "Stay with us!", pt: "Fica com a gente!" }, focus: "Stay",
        explanation: "Ana usa “stay” pra pedir que Léo continue ali com os dois.",
        art: studyArt(5, "quadra-explicacao-stay", "Léo começa a guardar a bola. Ana pede que ele fique com ela e Rafael."),
      },
      {
        line: { en: "I need to leave.", pt: "Preciso ir embora." }, focus: "leave",
        explanation: "Ana usa “leave” porque vai sair da quadra, enquanto Rafael e Léo ficam.",
        art: studyArt(5, "quadra-explicacao-leave", "Ana olha a mensagem no celular avisando que vieram buscá-la."),
      },
    ],
  },
  {
    ...seeYouTomorrow, id: "see-you-tomorrow-v2-challenge", kind: "Desafio", title: "Desafio na quadra",
    caption: "Imagine outras situações na quadra.",
    art: stayChallenge,
    exercises: [
      {
        mode: "choose", pictureFirst: true,
        instruction: "Ana e Léo vão jogar na outra cesta. Como Ana convida Rafael pra ir junto?",
        bank: { en: ["Stay with us!", "Come with us!", "I need to leave."], pt: ["Fica com a gente!", "Vem com a gente!", "Preciso ir embora."] },
        solution: { en: [1], pt: [1] },
        scene: { art: anotherHoopChallenge, speaker: "Ana" },
      },
      {
        mode: "choose", instruction: "Ana e Rafael vão buscar água. Léo fica na quadra com a bola. Complete a fala dele.",
        bank: { en: ["leave", "stay", "come"], pt: ["ir embora", "ficar", "vir"] },
        solution: { en: [1], pt: [1] }, cloze: { before: "I can", after: "here." },
        scene: {
          art: studyArt(5, "quadra-desafio-bola", "Léo fica na quadra com a bola enquanto Ana e Rafael saem para buscar água."),
          speaker: "Léo",
        },
      },
      {
        mode: "assemble", instruction: "Rafael deixou o caderno na sala, que já vai fechar. Monte a fala dele antes de sair.",
        bank: { en: ["to", "now.", "stay", "I", "leave", "need"], pt: ["ir", "agora.", "ficar", "Preciso", "embora"] },
        solution: { en: [3, 5, 0, 4, 1], pt: [3, 0, 4, 1] },
        scene: {
          art: studyArt(5, "quadra-desafio-caderno", "Rafael se volta para os amigos antes de sair da quadra para buscar o caderno."),
          speaker: "Rafael",
        },
      },
      {
        mode: "choose", instruction: "Ana ainda está no portão. Complete o que Léo diz pra chamar ela até a cesta.",
        bank: { en: ["Stay", "Leave", "Come"], pt: ["Fica", "Vai embora", "Vem"] },
        solution: { en: [2], pt: [2] }, cloze: { after: "here!" },
        scene: {
          art: studyArt(5, "quadra-desafio-chama-ana", "Léo chama Ana, que ainda está no portão, para perto da cesta.", true),
          speaker: "Léo",
        },
      },
      {
        mode: "choose", instruction: "Ana já chegou perto do Léo. Rafael pega a mochila. O que Léo diz pra pedir que Rafael fique?",
        bank: { en: ["Come", "Stay", "Leave"], pt: ["Vem", "Fica", "Vai embora"] },
        solution: { en: [1], pt: [1] }, cloze: { after: "with us!" },
        scene: { art: stayChallenge, speaker: "Léo" },
      },
    ],
    confirmation: "Você completou a conversa!",
  },
];
