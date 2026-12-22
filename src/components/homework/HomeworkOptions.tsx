import { hash } from "@/lib/expression-paint";
import type { HomeworkQuestion } from "@/lib/homework-api";

/** A place in an order still to be filled. */
const GAP = "–";

/** Her options, without the empty lines she may have left between them. */
const written = ({ options = [] }: HomeworkQuestion) => options.filter(option => option.trim());

/** The options as the student meets them: mixed the same way every time, on screen and on paper, and never already in order. */
function mixed(question: HomeworkQuestion) {
  const key = written(question);
  const mix = [...key].sort((a, b) => hash(question.prompt + a) - hash(question.prompt + b));
  return question.format === "order" && mix.join("\n") === key.join("\n") ? mix.reverse() : mix;
}

/** An answer in words: an order reads as a numbered list. */
export const answerText = ({ format }: HomeworkQuestion, answer = "") =>
  format === "order" && answer ? answer.split("\n").map((line, index) => `${index + 1}. ${line}`).join("\n") : answer;

/** Options are their own key: the right one first, or all in the right order. */
export const keyOf = (question: HomeworkQuestion) => question.format === "choice" ? written(question)[0] ?? "" : written(question).join("\n");
/** What the answer key says. */
export const keyText = (question: HomeworkQuestion) => question.format ? answerText(question, keyOf(question)) : question.answer;

/** Pressing puts a line in the first free place and pressing it again takes it out. Nothing else moves. */
function press(answer: string, option: string) {
  const places = answer ? answer.split("\n") : [];
  const at = places.indexOf(option), free = places.indexOf(GAP);
  if (at >= 0) places[at] = GAP;
  else if (free >= 0) places[free] = option;
  else places.push(option);
  while (places.at(-1) === GAP) places.pop();
  return places.join("\n");
}

/**
 * A question answered by pressing (22 December 2026, from a worksheet of
 * Inês's): choose the best summary, or number what happened, as she numbers it
 * down the left of the page. On paper, a box to mark or a line for the number.
 */
export function HomeworkOptions({ question, answer, name, paper, disabled, describedBy, onAnswer }: {
  question: HomeworkQuestion;
  answer: string;
  name: string;
  paper: boolean;
  disabled?: boolean;
  describedBy?: string;
  onAnswer?: (answer: string) => void;
}) {
  const order = question.format === "order";
  const places = order ? answer.split("\n") : [];
  const options = mixed(question);
  if (paper) return <>
    <p>{question.prompt}</p>
    {order ? <p className="homework-options__hint">Numera de 1 a {options.length}, pela ordem certa.</p> : null}
    <ul className={`homework-options${order ? " homework-options--order" : ""}`}>
      {options.map((option, index) => <li key={index}><span className="homework-options__box">{order ? places.indexOf(option) + 1 || "" : option === answer ? "X" : ""}</span>{option}</li>)}
    </ul>
  </>;
  return <fieldset aria-describedby={describedBy} disabled={disabled || !onAnswer}>
    <legend>{question.prompt}</legend>
    {order ? <p className="homework-options__hint">Carrega pela ordem certa.</p> : null}
    <div className={`homework-options${order ? " homework-options--order" : ""}`}>
      {options.map((option, index) => {
        if (!order) return <label className={option === answer ? "is-selected" : ""} key={index}>
          <input checked={option === answer} className="visually-hidden" name={name} onChange={() => onAnswer?.(option)} type="radio" />{option}
        </label>;
        const place = places.indexOf(option) + 1;
        return <button aria-pressed={place > 0} className={place ? "is-selected" : ""} key={index} onClick={() => onAnswer?.(press(answer, option))} type="button">
          <span aria-hidden="true" className="homework-dab">{place || ""}</span>
          <span>{option}{place ? <span className="visually-hidden"> número {place}</span> : null}</span>
        </button>;
      })}
    </div>
  </fieldset>;
}
