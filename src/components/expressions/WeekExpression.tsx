"use client";

import { ExpressionTurn } from "@/components/expressions/ExpressionTurn";
import { PaintedWords } from "@/components/expressions/PaintedWords";
import type { ExpressionOfTheWeek } from "@/lib/lesson-types-api";
import { LANGUAGE_CODE } from "@/lib/tutor";

/** The week's idiom under a booking, painted as on a student's own card. */
export function WeekExpression({ expression: item }: { expression: ExpressionOfTheWeek }) {
  return (
    <div className="expression-reading week-expression" data-paint="deep">
      <p className="week-expression__phrase" lang={LANGUAGE_CODE}><PaintedWords delay={500} id={item.id} paint="deep" text={item.expression} /></p>
      <div className="expression-reading__text"><ExpressionTurn after={1700} item={item} paint="deep" /></div>
    </div>
  );
}
