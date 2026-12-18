"use client";

import { useState } from "react";
import Link from "next/link";
import { AssetMark } from "@/components/BrandMarks";
import { LANGUAGE_CODE } from "@/lib/tutor";

const replies = [["Para aqui", "To have here"], ["Para levar", "To take away"]];

export function CoffeeConversation() {
  const [english, showEnglish] = useState(false);
  const [reply, choose] = useState<string[]>();
  return (
    <section id="coffee" className="coffee" aria-labelledby="coffee-title">
      <div>
        <h2 id="coffee-title">Let’s order a coffee.</h2>
        <p>You might already know what to ask for. It’s often the reply that catches you out.</p>
        <p>We’ll practise both sides together. If you get stuck, I’ll help you find the words.</p>
        <Link href="/lessons" className="button button--outline">See lesson prices</Link>
      </div>
      <div className="coffee-lines">
        <p className="eyebrow">You</p>
        <p lang={LANGUAGE_CODE}>Queria um café, se faz favor.</p>
        <p className="eyebrow">At the counter</p>
        <h3 lang={LANGUAGE_CODE}>É para aqui ou para levar?</h3>
        <button className="button answer-action coffee-translation" aria-expanded={english} onClick={() => showEnglish(!english)}>
          {english ? "Hide" : "Show"} English
        </button>
        {english && <p>Is that to have here or to take away?</p>}
        <div className="coffee-choices">
          {replies.map((line) => (
            <button key={line[0]} className="button button--outline button--compact" lang={LANGUAGE_CODE}
              aria-pressed={reply === line} onClick={() => choose(line)}>{line[0]}</button>
          ))}
        </div>
        <div role="status">
          {reply ? <div className="coffee-reply" key={reply[0]}>
            <AssetMark asset="/visuals/v2-splats/conversation-splat-generated-v2.webp" lands />
            <div><strong lang={LANGUAGE_CODE}>{reply[0]}, por favor.</strong><br />{reply[1]}, please.</div>
          </div> : "Either is fine. Try saying it out loud if you like."}
        </div>
      </div>
    </section>
  );
}
