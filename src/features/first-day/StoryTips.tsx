import type { StoryTip } from "./content";
import { EnglishWords } from "./WordMeaning";

export function StoryTips({ tip }: { tip: StoryTip }) {
  return <aside className="fd1-story-strip fd1-tip">
    <h2 lang="pt-BR">{tip.title}</h2>
    <ul>{tip.phrases.map(({ line, translation }) => <li key={line}>
      <span lang="en"><EnglishWords text={line}/></span>
      <small lang="pt-BR">{translation}</small>
    </li>)}</ul>
  </aside>;
}
