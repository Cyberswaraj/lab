import { describe, expect, it } from "vitest";
import { lessons } from "../os/registry";

/* Quizzes must not give the answer away by its shape. */
const quizzes = lessons.flatMap((l) => l.steps.flatMap((s) => (s.quiz ? [{ lesson: l.id, ...s.quiz }] : [])));
const len = (n: unknown) => (typeof n === "string" ? n.length : 0);

describe("quizzes", () => {
  it.each(quizzes.map((q) => [q.lesson, q] as const))("%s: the answer is not the stand-out longest option", (_, q) => {
    const right = len(q.options[q.answer]);
    const longestWrong = Math.max(...q.options.filter((_, i) => i !== q.answer).map(len));
    expect(right).toBeLessThanOrEqual(longestWrong + 3);
  });

  it("the answer is not usually the longest option", () => {
    const longest = quizzes.filter((q) => len(q.options[q.answer]) === Math.max(...q.options.map(len))).length;
    expect(longest / quizzes.length).toBeLessThan(0.4);
  });

  it("answers are spread over positions", () => {
    const counts = [0, 1, 2].map((i) => quizzes.filter((q) => q.answer === i).length);
    for (const c of counts) expect(c / quizzes.length).toBeLessThan(0.5);
  });
});
