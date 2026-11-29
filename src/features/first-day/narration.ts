export const FIRST_DAY_AUDIO_RATE = 1.3;

export const coverCopy = {
  title: "First Day",
  subtitle: ["Uma cadeira livre.", "Uma primeira conversa em inglês."],
  start: "Começa a história",
} as const;

export const examplesCopy = {
  title: "Três pedidos, uma ideia",
  description: "Na janela, à mesa e com o gibi, você está pedindo permissão. A situação muda, mas a forma de pedir é a mesma.",
} as const;

export const permissionRuleCopy = {
  title: "Peça permissão",
  lead: "“Can I…?” é um jeito de pedir permissão.",
  detail: "Depois de Can I, diga o que você quer fazer. Por exemplo, sentar ou abrir.",
} as const;

const anaIntroductionCaption = "Ana dá um sorriso e se apresenta.";

export const narration = {
  "lunchtime-pt": { text: "No intervalo, você pega a bandeja e procura um lugar.", bundled: true },
  "empty-chair-pt": { text: "Ana lê um gibi. Há uma cadeira livre ao lado dela.", bundled: true },
  "ana-looks-up-pt": { text: "Ana levanta os olhos e afasta a bolsa.", bundled: true },
  "ana-introduces-herself-pt": { text: anaIntroductionCaption, bundled: true },
  cover: { text: `${coverCopy.title}. ${coverCopy.subtitle.join(" ")} ${coverCopy.start}.` },
  "rafael-sits-pt": { text: "Rafael põe a bandeja na mesa e se senta ao lado de Ana. É hora de se apresentar.", bundled: true },
  "three-requests": { text: `${examplesCopy.title}. ${examplesCopy.description}` },
  "permission-rule": { text: `${permissionRuleCopy.title}. ${permissionRuleCopy.lead} ${permissionRuleCopy.detail}` },
  "door-instruction-pt": { text: "A porta está aberta. Antes de fechá-la, peça permissão à Ana." },
} as const;

export type NarrationClip = keyof typeof narration;

export const dialogue = {
  "learner-seat": { text: "Hi, can I sit here?" },
  "ana-sure": { text: "Sure!" },
  "rafael-intro": { text: "I’m Rafael, by the way.", bundled: true },
  "ana-intro": { text: "I’m Ana." },
  "example-window": { text: "Can I open it?" },
  "example-seat": { text: "Can I sit here?" },
  "example-comic": { text: "Can I see it?" },
  "challenge-door": { text: "Can I close the door?" },
  "ana-door-reply": { text: "Sure! It’s noisy out there.", bundled: true },
} as const;

export type DialogueClip = keyof typeof dialogue;
export type StudyDialogueClip = Extract<DialogueClip, `example-${string}`>;

export const wordVoices = {
  "Hi,": "word-hi", can: "word-can", Can: "word-can", I: "word-i", sit: "word-sit",
  "here?": "word-here", "I’m": "word-im", "Rafael,": "word-rafael", by: "word-by",
  the: "word-the", "way.": "word-way", close: "word-close", "door?": "word-door",
} as const;

export type FirstDayWord = keyof typeof wordVoices;
type WordClip = (typeof wordVoices)[FirstDayWord];
export type FirstDayVoiceClip = NarrationClip | DialogueClip | WordClip
  | "tutorial-lookup" | "tutorial-place"
  | "tutorial-door-en" | "tutorial-yes" | "tutorial-there";

export function firstDayVoiceRate(clip: FirstDayVoiceClip) {
  if (clip.startsWith("word-") || clip === "tutorial-yes" || clip === "tutorial-there") return 0.85;
  if (clip.startsWith("tutorial-")) return 1;
  return FIRST_DAY_AUDIO_RATE;
}
const voiceLines: Partial<Record<FirstDayVoiceClip, { text: string; bundled?: boolean }>> = { ...narration, ...dialogue };

export function firstDayVoiceUrl(clip: FirstDayVoiceClip) {
  if (clip.startsWith("tutorial-")) return `/first-day-part-one/audio/${clip}.mp3`;
  if (clip.startsWith("word-") || voiceLines[clip]?.bundled) return `/first-day-part-one/audio/${clip}.mp3`;
  return `/first-day/${clip in dialogue ? "dialogue" : "narration"}/${clip}.mp3`;
}

export const arrivalNarration = ["lunchtime-pt", "empty-chair-pt"] as const;
export const coverNarration = ["cover"] as const;
export const seatedNarration = ["rafael-sits-pt"] as const;
