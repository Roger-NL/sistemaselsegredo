import type { BalloonPrint } from "./StoryPanel";
import type { Bilingual } from "./part-two-content";

type Edition = BalloonPrint["desktop"];

function lettering(mouth: NonNullable<Edition["mouth"]>, space: NonNullable<Edition["space"]>, width: number,
  readingOrder: Edition["readingOrder"] = "row"): Edition {
  return { mouth, space, oval: [0, 0, width, 0], headTop: .025, readingOrder };
}

function courtLettering(mouth: NonNullable<Edition["mouth"]>, portraitMouth = mouth): BalloonPrint {
  return {
    desktop: lettering(mouth, [.28, .025, .73, .27], 300),
    portrait: lettering(portraitMouth, [.23, .025, .78, .26], 185),
  };
}

function cafeteriaLettering(mouth: NonNullable<Edition["mouth"]>, tailGuide: NonNullable<Edition["tailGuide"]>,
  space: NonNullable<Edition["space"]>, width: number): Edition {
  return { ...lettering(mouth, space, width), tailGuide };
}

// Positions are fractions of the actual desktop and portrait drawings. The
// rectangles leave the faces, gestures and comic book outside the lettering.
export const sequelBalloonPrints: Readonly<Record<string, BalloonPrint>> = {
  "v2-leo-chega": {
    desktop: lettering([.474, .221], [.515, .02, .77, .26], 306, "stack"),
    portrait: lettering([.446, .292], [.09, .022, .94, .217], 316),
  },
  "v2-ana-apresenta": {
    desktop: { ...lettering([.295, .373], [.065, .018, .56, .17], 552), tailBeat: 1 },
    portrait: lettering([.208, .454], [.125, .021, .94, .279], 318),
  },
  "v2-rafael-cumprimenta": {
    desktop: lettering([.738, .384], [.50, .023, .72, .29], 235),
    portrait: lettering([.811, .460], [.14, .024, .85, .30], 236),
  },
  "v2-leo-retribui": {
    desktop: lettering([.505, .395], [.34, .019, .70, .17], 418),
    portrait: lettering([.634, .444], [.125, .017, .86, .235], 295),
  },
  "v2-ana-explica": {
    desktop: { ...lettering([.300, .380], [.04, .018, .535, .148], 573), tailBeat: 1 },
    portrait: lettering([.279, .450], [.07, .018, .95, .237], 330),
  },
  "v2-rafael-pede": {
    desktop: lettering([.732, .384], [.46, .022, .709, .26], 286),
    portrait: lettering([.715, .420], [.09, .022, .85, .242], 246),
  },
  "v2-leo-empresta": {
    desktop: lettering([.429, .383], [.503, .018, .745, .292], 320, "stack"),
    portrait: { ...lettering([.429, .423], [.095, .018, .95, .235], 328), tailBeat: 1 },
  },
  "v2-rafael-combina": {
    desktop: cafeteriaLettering([.713, .384], [.607, .374], [.445, .032, .677, .24], 224),
    portrait: cafeteriaLettering([.745, .43], [.585, .438], [.25, .026, .78, .23], 168),
  },
  "v2-leo-confirma": {
    desktop: cafeteriaLettering([.50, .37], [.606, .357], [.522, .032, .716, .235], 164),
    portrait: cafeteriaLettering([.54, .42], [.628, .417], [.345, .026, .765, .213], 140),
  },
  "v2-rafael-agradece": {
    desktop: cafeteriaLettering([.706, .39], [.596, .399], [.488, .035, .665, .225], 174),
    portrait: cafeteriaLettering([.737, .445], [.584, .441], [.27, .026, .78, .235], 146),
  },
  "v2-ana-concorda": {
    desktop: cafeteriaLettering([.322, .434], [.399, .407], [.385, .03, .675, .213], 258),
    portrait: cafeteriaLettering([.342, .49], [.478, .49], [.203, .025, .75, .229], 184),
  },
  "v2-rafael-despede": {
    desktop: cafeteriaLettering([.692, .185], [.655, .155], [.386, .018, .656, .19], 135),
    portrait: cafeteriaLettering([.666, .287], [.604, .262], [.155, .03, .55, .27], 120),
  },
  "cafeteria-ate-amanha": {
    desktop: cafeteriaLettering([.58, .414], [.489, .421], [.224, .028, .516, .31], 206),
    portrait: cafeteriaLettering([.58, .414], [.489, .421], [.25, .027, .548, .28], 163),
  },
  "v2-ana-leo-acenam": {
    desktop: {
      ...lettering([.535, .455], [.31, .026, .56, .225], 151),
      sharedTail: {
        fork: [.43, .205],
        branches: [
          { mouth: [.315, .468], bend: [.445, .29], approach: [.357, .466] },
          { mouth: [.535, .455], bend: [.628, .216], approach: [.575, .445] },
        ],
      },
    },
    portrait: {
      ...lettering([.707, .475], [.275, .024, .73, .27], 126),
      sharedTail: {
        fork: [.50, .252],
        branches: [
          { mouth: [.373, .508], bend: [.463, .354], approach: [.417, .505] },
          { mouth: [.707, .493], bend: [.763, .257], approach: [.775, .486] },
        ],
      },
    },
  },
  "quadra-desafio-garrafa": courtLettering([.33, .43], [.345, .364]),
  "quadra-desafio-bola": courtLettering([.414, .30]),
  "quadra-desafio-caderno": courtLettering([.62, .34]),
  "quadra-desafio-chama-ana": courtLettering([.372, .365], [.367, .445]),
  "quadra-desafio-fica-rafael": courtLettering([.438, .389], [.419, .344]),
};

export const sequelSpeechBeats: Readonly<Record<string, readonly [Bilingual, Bilingual]>> = {
  "v2-leo-chega": [
    { en: "Hi, Ana! I see you finished the comic.", pt: "Olá, Ana! Vi que você já terminou o gibi." },
    { en: "Did you like it?", pt: "Gostou?" },
  ],
  "v2-ana-apresenta": [
    { en: "I loved it!", pt: "Adorei!" },
    { en: "Oh, Leo, this is Rafael, our new classmate.", pt: "Ah, Léo, esse é o Rafael, nosso colega novo." },
  ],
  "v2-leo-retribui": [
    { en: "Nice to meet you, Rafael!", pt: "Prazer em te conhecer, Rafael!" },
    { en: "Do you like comics too?", pt: "Você também gosta de gibi?" },
  ],
  "v2-ana-explica": [
    { en: "Oh, Rafael, this is actually Leo’s comic. He lent it to me.", pt: "Ah, Rafael, esse gibi é do Léo, na verdade. Foi ele que me emprestou." },
    { en: "He loves comics and has a huge collection.", pt: "Ele adora gibis e tem uma coleção enorme." },
  ],
  "v2-leo-empresta": [
    { en: "Sure, man! You can take this one today.", pt: "Claro, cara! Pode levar esse hoje." },
    { en: "And if you want, I can bring the new issue tomorrow, too.", pt: "E, se quiser, amanhã eu trago a edição nova também." },
  ],
};

export function sequelSpeechSplit(id: string, lang: keyof Bilingual, fullLine: string | undefined, pieces: readonly string[]) {
  const beats = sequelSpeechBeats[id];
  if (!beats || pieces.join(" ") !== fullLine) return 0;
  return pieces.findIndex((_, index) => pieces.slice(0, index + 1).join(" ") === beats[0][lang]) + 1;
}
