import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import type { RefObject } from "react";
import { FirstDayForwardButton, type SpeechNavigation } from "./FirstDayForwardButton";
import { firstDayPartCount } from "./content";
import { dubChapter, dubEnding } from "./first-day-dub";
import type { ComicChapter } from "./first-day-progress";
import { DubbedText } from "./ReadAlongText";
import "./part-two-opening.css";

const copy = {
  2: { title: "O desenho no gibi", description: "Ana está com um gibi aberto na mesa." },
  3: { title: "Conhecendo Léo", description: "Léo chega à mesa de Ana e Rafael." },
  4: { title: "O gibi emprestado", description: "Rafael descobre de quem é o gibi." },
  5: { title: "Da mesa pra quadra", description: "Antes de voltar pra aula, os três combinam de jogar basquete." },
};

type SheetProps = { titleRef: RefObject<HTMLHeadingElement | null> };

export function ChapterOpening({ chapter, titleRef, speech, onBack, onOpen }: SheetProps & {
  chapter: ComicChapter;
  speech: SpeechNavigation;
  onBack: () => void;
  onOpen: () => void;
}) {
  const { title, description } = copy[chapter];

  return <section className="fd-chapter-page" aria-labelledby="fd-chapter-title">
    <div className="fd-chapter-sheet">
      <div className="fd-chapter-copy">
        <div className="fd-chapter-top">
          <span>Parte {chapter} de {firstDayPartCount}</span>
        </div>
        <h1 id="fd-chapter-title" ref={titleRef} tabIndex={-1} lang="pt-BR">{title}</h1>
        <p lang="pt-BR"><DubbedText track={dubChapter[chapter][0]} text={description}/></p>
      </div>
    </div>
    <nav className="fd1-nav" aria-label="Navegação da página">
      <button type="button" className="lo-secondary" onClick={onBack}><ArrowLeft size={19} aria-hidden="true"/> Anterior</button>
      <FirstDayForwardButton speech={speech} onClick={onOpen}>{chapter === 2 ? "Abrir o gibi" : `Começar a Parte ${chapter}`} <ArrowRight size={19} aria-hidden="true"/></FirstDayForwardButton>
    </nav>
  </section>;
}

export function LessonEnding({ titleRef, onBack, onLeave }: SheetProps & {
  onBack: () => void;
  onLeave: () => void;
}) {
  return <section className="fd-chapter-page" aria-labelledby="fd-chapter-title">
    <div className="fd-chapter-sheet">
      <div className="fd-chapter-copy">
        <div className="fd-chapter-top"><span lang="en">First Day</span></div>
        <h1 id="fd-chapter-title" ref={titleRef} tabIndex={-1} lang="pt-BR"><DubbedText track={dubEnding[0]} text="Aula concluída!"/></h1>
        <p lang="pt-BR"><DubbedText track={dubEnding[0]} text="Você conheceu Ana e Léo. Amanhã, no almoço, vocês se encontram de novo na mesma mesa."/></p>
      </div>
    </div>
    <nav className="fd1-nav" aria-label="Navegação da página">
      <button type="button" className="lo-secondary" onClick={onBack}><ArrowLeft size={19} aria-hidden="true"/> Rever atividade</button>
      <Link href="/" className="lo-secondary fd-ending-exit" onClick={onLeave}>Voltar ao painel <ArrowRight size={19} aria-hidden="true"/></Link>
    </nav>
  </section>;
}
