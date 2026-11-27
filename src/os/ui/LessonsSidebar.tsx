import { useLessons, useLessonTaskWatcher } from "../lessons";
import { lessons } from "../registry";

/** Docked lessons panel (right). Collapses to a thin tab; never a floating window. */
export function LessonsSidebar() {
  useLessonTaskWatcher();
  const s = useLessons();
  if (!s.open)
    return (
      <aside className="lessons is-collapsed">
        <button className="lessons-tab" onClick={() => s.setOpen(true)}>
          Lessons
        </button>
      </aside>
    );
  const lesson = lessons[s.lessonIdx];
  const step = lesson?.steps[s.stepIdx];
  if (!lesson || !step)
    return (
      <aside className="lessons">
        <p>No lessons yet.</p>
      </aside>
    );
  const Body = step.body;
  const quizKey = `${lesson.id}/${s.stepIdx}`;
  const chosen = s.quizAnswers[quizKey];
  return (
    <aside className="lessons">
      <header className="lessons-head">
        <select value={s.lessonIdx} onChange={(e) => s.go(Number(e.target.value), 0)}>
          {lessons.map((l, i) => (
            <option key={l.id} value={i}>
              {l.order}. {l.title}
            </option>
          ))}
        </select>
        <button aria-label="Collapse lessons" onClick={() => s.setOpen(false)}>
          ›
        </button>
      </header>
      <div className="lessons-body">
        <p className="lessons-progress">
          Step {s.stepIdx + 1} of {lesson.steps.length}
        </p>
        <h2>{step.title}</h2>
        <Body />
        {step.tasks?.length ? (
          <ul className="lessons-tasks">
            {step.tasks.map((t) => {
              const done = !!s.doneTasks[`${lesson.id}/${s.stepIdx}/${t.id}`];
              return (
                <li key={t.id} className={done ? "is-done" : ""}>
                  <span className="check">{done ? "✓" : ""}</span>
                  {t.text}
                </li>
              );
            })}
          </ul>
        ) : null}
        {step.quiz && (
          <div className="quiz">
            <p className="quiz-q">{step.quiz.question}</p>
            {step.quiz.options.map((o, i) => (
              <button
                key={i}
                className={`quiz-option${chosen === i ? (i === step.quiz!.answer ? " is-right" : " is-wrong") : ""}`}
                onClick={() => s.answer(quizKey, i)}
              >
                {o}
              </button>
            ))}
            {chosen !== undefined && <div className="quiz-explain">{step.quiz.explain}</div>}
          </div>
        )}
      </div>
      <footer className="lessons-nav">
        <button onClick={s.prev} disabled={s.lessonIdx === 0 && s.stepIdx === 0}>
          Previous
        </button>
        <button onClick={s.next}>Next</button>
      </footer>
    </aside>
  );
}
