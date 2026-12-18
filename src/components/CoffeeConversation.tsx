"use client";

import { useEffect, useId, useRef, useState } from "react";
import { LANGUAGE_CODE } from "@/lib/tutor";

const replies = [["Para aqui", "To have here"], ["Para levar", "To take away"]];

function Line({ speaker, phrase, translation }: { speaker: string; phrase: string; translation: string }) {
  const id = useId();
  const [english, showEnglish] = useState(false);
  return (
    <div className="coffee-line">
      <span className="eyebrow">{speaker}</span>
      <p lang={LANGUAGE_CODE}>{phrase}</p>
      <button type="button" className="coffee-translation" aria-expanded={english} aria-controls={id}
        onClick={() => showEnglish(!english)}>
        {english ? "Hide" : "Show"} English<span className="visually-hidden"> for {phrase}</span>
      </button>
      <p className="coffee-english" id={id} hidden={!english}>{translation}</p>
    </div>
  );
}

export function CoffeeConversation() {
  const [atCounter, setAtCounter] = useState(false);
  const [reply, choose] = useState<string[]>();
  const question = useRef<HTMLDivElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [round, restart] = useState(0);

  useEffect(() => {
    if (!atCounter && !round) return;
    const turn = !atCounter ? next.current : reply ? answer.current : question.current;
    if (!reply) turn?.focus({ preventScroll: true });
    turn?.scrollIntoView({
      block: "nearest",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, [atCounter, reply, round]);

  return (
    <section id="coffee" className="coffee" aria-labelledby="coffee-title">
      <div className="coffee-lines">
        <header>
          <h2 id="coffee-title">Let’s order a coffee.</h2>
          <p>I’ll be behind the counter. You go first.</p>
        </header>
        <div className="coffee-chat">
          <Line key={round} speaker="You" phrase="Queria um café, se faz favor." translation="I’d like a coffee, please." />
          {!atCounter ? (
            <button className="button button--blue coffee-next" type="button" ref={next}
              onClick={() => setAtCounter(true)}>See my reply</button>
          ) : (
            <div className="coffee-counter" ref={question} tabIndex={-1} role="group" aria-label="At the counter">
              <Line speaker="At the counter" phrase="É para aqui ou para levar?" translation="Is that to have here or to take away?" />
              <div className="coffee-choices" role="group" aria-label="Choose your reply">
                {replies.map((line) => (
                  <button key={line[0]} type="button" lang={LANGUAGE_CODE}
                    aria-pressed={reply === line} onClick={() => choose(line)}>{line[0]}</button>
                ))}
              </div>
            </div>
          )}
          <div aria-live="polite" aria-atomic="true">
            {reply && <div className="coffee-reply" ref={answer} key={reply[0]}>
              <Line speaker="You" phrase={`${reply[0]}, por favor.`} translation={`${reply[1]}, please.`} />
              <button type="button" className="button button--blue coffee-next" onClick={() => {
                choose(undefined);
                setAtCounter(false);
                restart(round + 1);
              }}>Start again</button>
            </div>}
          </div>
        </div>
      </div>
    </section>
  );
}
