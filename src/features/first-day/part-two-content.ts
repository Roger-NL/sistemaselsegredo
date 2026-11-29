import type { FirstDayArt } from "./content";
import type { BalloonPrint } from "./StoryPanel";

export type Bilingual = { en: string; pt: string };
export type PartTwoArt = { image: FirstDayArt; portraitImage: FirstDayArt; placement?: BalloonPrint };
type CharacterLine = Bilingual & { speaker: string };
type PageInfo = {
  part: 2 | 3 | 4; partTitle: string; id: string; title: string; caption: string;
};

export type ComicAction = PageInfo & {
  kind: "Ação"; before: PartTwoArt; after: PartTwoArt;
  replyCaption: string;
  prefix?: Bilingual; words: readonly string[]; order: readonly number[]; translations: readonly string[];
  aside?: CharacterLine;
  reply: Bilingual & { speaker?: string };
};
export type ComicExample = { context?: string; narrator?: string; line: Bilingual; art: PartTwoArt; focus?: string };
export type RulePiece = { token: string; meaning: string };
type ComicExamples = PageInfo & { kind: "Tirinha"; panels: readonly ComicExample[] };
type ComicRule = PageInfo & {
  kind: "Explicação"; pieces: readonly RulePiece[]; vocabulary?: true;
  examples: readonly {
    line: Bilingual; explanation: string; art: PartTwoArt;
    tokens?: readonly { text: string; piece?: number }[];
  }[];
};
export type ComicRound = {
  instruction: string; bank: readonly string[]; solution: readonly number[]; translation: string; art: PartTwoArt;
  order?: readonly number[];
  translations?: readonly string[];
  speaker?: string;
  label: string;
  retryHint: string;
  choice?: true;
};
export type PartialRequestCopy = {
  fixed: readonly [string, string, string]; glossary: string; answerHint: string;
  reply: Bilingual; closing: Bilingual; revealArt: PartTwoArt;
};
type ComicChallenge = PageInfo & {
  kind: "Desafio"; revealCaption: string; completeCaption?: string;
} & ({ rounds: readonly [ComicRound]; partialRequest: PartialRequestCopy }
  | { rounds: readonly [ComicRound, ComicRound]; partialRequest?: undefined });
export type PartTwoPage = ComicAction | ComicExamples | ComicRule | ComicChallenge;

const artDirectories = { 2: "two", 3: "three", 4: "four" } as const;

export function comicArt(part: PageInfo["part"], file: string, alt: string, placement?: BalloonPrint): PartTwoArt {
  const base = `/first-day-part-${artDirectories[part]}`;
  return {
    image: { src: `${base}/pc/${file}.webp`, width: 1488, height: 837, alt },
    portraitImage: { src: `${base}/celular/${file}.webp`, width: 900, height: 1350, alt },
    ...(placement && { placement }),
  };
}

const request = comicArt(2, "pedido", "Rafael se inclina para olhar o gibi que Ana está lendo. Pela fresta da página, aparece um pedaço do telhado terracota.");
const show = comicArt(2, "mostra", "Ana gira o gibi aberto para Rafael e aponta para a torre e as arcadas.");
const reaction = comicArt(2, "reacao", "Rafael olha a ilustração e sorri para Ana.");
const agreement = comicArt(2, "confirma", "Ana sorri para Rafael.");

function locationArt(file: string, alt: string, hasPortrait = false): PartTwoArt {
  const image = { src: `/first-day-part-two/pc/lugar-${file}.webp`, width: 1280, height: 960, alt };
  const portraitImage = hasPortrait
    ? { src: `/first-day-part-two/celular/lugar-${file}.webp`, width: 900, height: 1350, alt }
    : image;
  return { image, portraitImage };
}

const base = { part: 2, partTitle: "O desenho no gibi" } as const;

export const partTwoPages: readonly PartTwoPage[] = [
  {
    ...base, id: "the-comic-1", kind: "Ação", title: "Peça para ver o desenho",
    caption: "Rafael repara num desenho no gibi.",
    replyCaption: "Ana inclina o gibi na direção de Rafael.",
    before: request, after: show, prefix: { en: "Wow!", pt: "Uau!" },
    words: ["Can", "you", "show", "me?"], order: [2, 0, 3, 1],
    translations: ["Uau!", "Uau!", "Uau! Pode…", "Uau! Pode mostrar…", "Uau! Pode me mostrar?"],
    reply: { en: "Here, look.", pt: "Aqui, olha." },
  },
  {
    ...base, id: "the-comic-2", kind: "Ação", title: "Reaja ao desenho",
    caption: "Agora Rafael consegue ver o desenho inteiro.",
    replyCaption: "Ana dá um sorriso.",
    before: reaction, after: agreement, words: ["That’s", "so", "cool!"], order: [2, 0, 1],
    translations: ["", "Isso é…", "Isso é tão…", "Que legal!"],
    reply: { en: "I know, right?", pt: "Pois é, né?" },
  },
  {
    ...base, id: "the-comic-3", kind: "Tirinha", title: "Onde está?",
    caption: "No pátio, Rafael fala sobre onde está a mochila. Repare nos gestos dele nos três quadros.",
    panels: [
      {
        line: { en: "It’s here.", pt: "Está aqui." }, focus: "here",
        narrator: "Rafael aponta para a mochila ao lado dos pés.",
        art: locationArt("tirinha-here", "Rafael aponta com as duas mãos para a mochila ao lado dos seus pés."),
      },
      {
        line: { en: "It’s there.", pt: "Está ali." }, focus: "there",
        narrator: "Agora ele aponta para a mochila no outro banco.",
        art: locationArt("tirinha-there", "Rafael aponta com as duas mãos para a mochila em cima de um banco mais distante."),
      },
      {
        line: { en: "Where is the bag?", pt: "Onde está a mochila?" }, focus: "Where",
        narrator: "Rafael abre as mãos e pergunta pela mochila.",
        art: locationArt("tirinha-where", "Rafael abre as mãos e olha para Ana enquanto pergunta pela mochila."),
      },
    ],
  },
  {
    ...base, id: "the-comic-4", kind: "Explicação", title: "Como dizer onde algo está",
    caption: "Para perguntar onde está o caderno, Ana diz “Where is my notebook?”\nCom o caderno ao lado, ela diz “It’s here”. No outro banco, “It’s there”.",
    vocabulary: true,
    pieces: [
      { token: "Here", meaning: "aqui · perto de quem fala" },
      { token: "There", meaning: "ali · mais longe" },
      { token: "Where", meaning: "onde · pergunta o lugar" },
    ],
    examples: [
      {
        line: { en: "My notebook is here.", pt: "Meu caderno está aqui." },
        explanation: "O caderno está perto da Ana. Por isso, ela diz “here”.",
        art: locationArt("explicacao-here", "Ana indica o caderno que está ao alcance da mão."),
        tokens: [{ text: "My notebook is" }, { text: "here.", piece: 0 }],
      },
      {
        line: { en: "My notebook is there.", pt: "Meu caderno está ali." },
        explanation: "Ana diz “there” porque o caderno está num banco mais longe dela.",
        art: locationArt("explicacao-there", "Ana aponta para o caderno num banco mais distante."),
        tokens: [{ text: "My notebook is" }, { text: "there.", piece: 1 }],
      },
      {
        line: { en: "Where is my notebook?", pt: "Onde está meu caderno?" },
        explanation: "Ana começa com “where” quando quer perguntar ao Rafael onde está o caderno.",
        art: locationArt("explicacao-where", "Ana olha para Rafael e pergunta onde está o caderno."),
        tokens: [{ text: "Where", piece: 2 }, { text: "is my notebook?" }],
      },
    ],
  },
  {
    ...base, id: "the-comic-5", kind: "Desafio", title: "Onde está o gibi?",
    caption: "No pátio, Rafael procura o gibi.",
    revealCaption: "Ana aponta para o gibi num banco mais distante.",
    rounds: [
      {
        label: "Rafael pergunta", speaker: "Rafael",
        instruction: "Monte a pergunta de Rafael para descobrir onde está o gibi.",
        retryHint: "Comece com a palavra que significa “onde”.",
        bank: ["the", "comic?", "Where", "is", "Here", "There"], solution: [2, 3, 0, 1],
        order: [4, 3, 1, 2, 5, 0],
        translation: "Onde está o gibi?", translations: ["", "Onde…", "Onde está…", "Onde está o…", "Onde está o gibi?"],
        art: locationArt("desafio-pergunta", "No pátio, Rafael pergunta à Ana onde está o gibi.", true),
      },
      {
        label: "Ana responde", speaker: "Ana", choice: true,
        instruction: "Observe a cena. O que a Ana responde?",
        retryHint: "Ana já sabe onde está o gibi. Repare na distância.",
        bank: ["It’s here.", "It’s there.", "Is it there?"], solution: [1], translation: "Está ali.",
        art: locationArt("desafio-resposta", "Ana aponta para o gibi em cima de um banco distante dos dois.", true),
      },
    ],
  },
];
