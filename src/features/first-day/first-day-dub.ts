import type { FirstDayVoiceClip } from "./narration";
import type { PrologueStep } from "./prologue";

type Clips = readonly FirstDayVoiceClip[];

type DubPage = {
  intro: Clips;
  study?: Clips;
  frames?: readonly { intro?: Clips; answer?: Clips; after?: Clips }[];
  rounds?: readonly { prompt?: Clips; answer?: Clips; hint?: Clips }[];
  complete?: Clips;
};

export const dubTutorial: Record<PrologueStep, Clips> = {
  intro: ["tutorial-lookup"],
  drag: ["tutorial-place"],
  language: ["dub-prologue-read", "tutorial-door-en"],
  arrival: ["dub-prologue-arrival", "dub-prologue-cafeteria", "dub-prologue-finish"],
};

export const dubTutorialActions = {
  intro: ["tutorial-yes"],
  drag: [
    ["dub-prologue-hi", "dub-prologue-second-word"],
    ["tutorial-there", "dub-prologue-hi-there"],
  ],
} as const satisfies { intro: Clips; drag: readonly Clips[] };

export const dubChapter = {
  2: ["dub-part-two-cover"],
  3: ["dub-part-three-cover"],
  4: ["dub-part-four-cover"],
  5: ["dub-part-five-cover"],
} as const satisfies Record<2 | 3 | 4 | 5, Clips>;

export const dubEnding = ["dub-ending"] as const satisfies Clips;

// Clip order follows the lesson. Keep solved dialogue separate from prompts and hints.
const dubPages: Partial<Record<string, DubPage>> = {
  "ask-to-sit": {
    intro: ["lunchtime-pt", "empty-chair-pt", "dub-p01-drag"],
  },
  "ana-makes-room": {
    intro: ["ana-looks-up-pt", "ana-sure"],
    study: ["dub-p02-example-intro", "dub-p02-of-course", "dub-p02-go-ahead", "dub-p02-no-problem"],
  },
  "meet-ana": {
    intro: ["rafael-sits-pt"],
  },
  "ana-introduces-herself": {
    intro: ["ana-introduces-herself-pt", "ana-intro"],
    study: ["dub-p04-example-intro", "dub-p04-call-me", "dub-p04-go-by"],
  },
  "permission-examples": {
    intro: ["three-requests"],
    study: [
      "dub-p05-window-setup", "example-window",
      "dub-p05-seat-setup", "example-seat",
      "dub-p05-comic-setup", "example-comic",
    ],
  },
  "permission-rule": {
    intro: ["permission-rule"],
    study: ["dub-p06-seat", "dub-p06-seat-note", "dub-p06-open", "dub-p06-open-note"],
  },
  "close-the-door": {
    intro: ["door-instruction-pt"],
  },
  "the-comic-1": {
    intro: ["dub-p08-intro", "dub-p08-drag"],
    frames: [{ answer: ["dub-p08-rafael", "dub-p08-reply-setup", "dub-p08-ana"] }],
  },
  "the-comic-2": {
    intro: ["dub-p09-intro"],
    frames: [{ answer: ["dub-p09-rafael", "dub-p09-reply-setup", "dub-p09-ana"] }],
  },
  "the-comic-3": {
    intro: ["dub-p10-intro"],
    study: [
      "dub-p10-here-setup", "dub-p10-here",
      "dub-p10-there-setup", "dub-p10-there",
      "dub-p10-where-setup", "dub-p10-where",
    ],
  },
  "the-comic-4": {
    intro: ["dub-p11-intro"],
    study: [
      "dub-p11-here", "dub-p11-here-note",
      "dub-p11-there", "dub-p11-there-note",
      "dub-p11-where", "dub-p11-where-note",
    ],
  },
  "the-comic-5": {
    intro: ["dub-p12-intro"],
    rounds: [
      {
        prompt: ["dub-p12-question"],
        answer: ["dub-p12-rafael"],
        hint: ["dub-p12-question-hint"],
      },
      {
        prompt: ["dub-p12-reply-setup", "dub-p12-reply"],
        answer: ["dub-p12-ana"],
        hint: ["dub-p12-reply-hint"],
      },
    ],
  },
  "meet-leo-v2-arrival": {
    intro: ["dub-p13-intro"],
    frames: [
      { intro: ["dub-p13-prompt"], answer: ["dub-p13-leo-first", "dub-p13-leo-second"] },
      { intro: ["dub-p13-ana-first", "dub-p13-ana-second"] },
    ],
  },
  "meet-leo-v2-greetings": {
    intro: [],
    frames: [
      { intro: ["dub-p14-prompt-rafael"], answer: ["dub-p14-rafael"] },
      { intro: ["dub-p14-prompt-leo"], answer: ["dub-p14-leo-first", "dub-p14-leo-second"] },
    ],
  },
  "meet-leo-v2-strip": {
    intro: ["dub-p15-intro"],
    study: [
      "dub-p15-rafael-setup", "dub-p15-this-rafael",
      "dub-p15-leo-setup", "dub-p15-this-leo",
      "dub-p15-meet-setup", "dub-p15-meet-rafael",
    ],
  },
  "meet-leo-v2-explanation": {
    intro: ["dub-p16-intro"],
    study: ["dub-p16-this-rafael", "dub-p16-this-note", "dub-p16-meet-leo", "dub-p16-meet-note"],
  },
  "meet-leo-v2-challenge": {
    intro: [],
    rounds: [{ prompt: ["dub-p17-prompt"], answer: ["dub-p17-rafael"] }],
    complete: ["dub-p17-complete"],
  },
  "borrow-comic-v2-request": {
    intro: [],
    frames: [
      { intro: ["dub-p18-ana-first", "dub-p18-ana-second"] },
      { intro: ["dub-p18-prompt"], answer: ["dub-p18-rafael"] },
    ],
  },
  "borrow-comic-v2-lending": {
    intro: [],
    frames: [{ intro: ["dub-p19-prompt"], answer: ["dub-p19-leo-first", "dub-p19-leo-second"] }],
  },
  "borrow-comic-v2-strip": {
    intro: ["dub-p20-intro"],
    study: [
      "dub-p20-permit-setup", "dub-p20-permit",
      "dub-p20-help-setup", "dub-p20-help",
      "dub-p20-ask-setup", "dub-p20-ask",
    ],
  },
  "borrow-comic-v2-explanation": {
    intro: ["dub-p21-intro"],
    study: [
      "dub-p21-permit", "dub-p21-permit-note",
      "dub-p21-help", "dub-p21-help-note",
      "dub-p21-ask", "dub-p21-ask-note",
    ],
  },
  "borrow-comic-v2-challenge": {
    intro: [],
    rounds: [{ prompt: ["dub-p22-prompt"], answer: ["dub-p22-rafael"] }],
    complete: ["dub-p22-complete"],
  },
  "see-you-tomorrow-v2-meeting": {
    intro: ["dub-p23-intro"],
    frames: [
      { intro: ["dub-p23-prompt-rafael"], answer: ["dub-p23-rafael"] },
      { intro: ["dub-p23-prompt-leo"], answer: ["dub-p23-leo"] },
    ],
  },
  "see-you-tomorrow-v2-thanks": {
    intro: ["dub-p24-intro"],
    frames: [{
      intro: ["dub-p24-prompt"],
      answer: ["dub-p24-rafael"],
      after: ["dub-p24-example-intro", "dub-p24-thank-you", "dub-p24-thanks-a-lot"],
    }],
  },
  "see-you-tomorrow-v2-invite": {
    intro: ["dub-p25-intro", "dub-p25-ana"],
  },
  "see-you-tomorrow-v2-bell": {
    intro: ["dub-p26-intro"],
    frames: [{ intro: ["dub-p26-prompt"], answer: ["dub-p26-rafael"] }],
  },
  "see-you-tomorrow-v2-goodbye": {
    intro: ["dub-p27-intro", "dub-p27-rafael"],
  },
  "see-you-tomorrow-v2-wave": {
    intro: ["dub-p28-intro", "dub-p28-duet"],
  },
  "see-you-tomorrow-v2-exit": {
    intro: ["dub-p29-intro"],
  },
  "see-you-tomorrow-v2-strip": {
    intro: ["dub-p30-intro"],
    study: [
      "dub-p30-come-setup", "dub-p30-come",
      "dub-p30-stay-setup", "dub-p30-stay",
      "dub-p30-leave-setup", "dub-p30-leave",
    ],
  },
  "see-you-tomorrow-v2-explanation": {
    intro: ["dub-p31-intro"],
    study: [
      "dub-p31-come", "dub-p31-come-note",
      "dub-p31-stay", "dub-p31-stay-note",
      "dub-p31-leave", "dub-p31-leave-note",
    ],
  },
  "see-you-tomorrow-v2-challenge": {
    intro: ["dub-p32-intro"],
    rounds: [
      { prompt: ["dub-p32-prompt"], answer: ["dub-p32-ana"] },
      { prompt: ["dub-p33-prompt"], answer: ["dub-p33-leo"] },
      { prompt: ["dub-p34-prompt"], answer: ["dub-p34-rafael"] },
      { prompt: ["dub-p35-prompt"], answer: ["dub-p35-leo"] },
      { prompt: ["dub-p36-prompt"], answer: ["dub-p36-leo"] },
    ],
    complete: ["dub-p36-complete"],
  },
};

export function dubPage(pageId: string) {
  return dubPages[pageId];
}
