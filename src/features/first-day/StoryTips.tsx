import type { StoryTip } from "./content";
import type { FirstDayVoiceClip } from "./narration";
import { DubbedText } from "./ReadAlongText";

export function StoryTips({ tip, tracks }: { tip: StoryTip; tracks?: readonly FirstDayVoiceClip[] }) {
  return <aside className="fd1-story-strip fd1-tip">
    <h2 lang="pt-BR"><DubbedText track={tracks?.[0]} text={tip.title}/></h2>
    <ul>{tip.phrases.map(({ line, translation }, index) => <li key={line}>
      <span lang="en"><DubbedText track={tracks?.[index + 1]} text={line} glossary/></span>
      <small lang="pt-BR">{translation}</small>
    </li>)}</ul>
  </aside>;
}
