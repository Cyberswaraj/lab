import { courseOf, courses, courseTitle } from "../courses";
import { useLessons, useLessonTaskWatcher } from "../lessons";
import { lessons } from "../registry";
import { Button, Icon, IconButton, openMenu } from "./kit";

/** Docked lessons panel (right). Collapses to a thin tab; never a floating window. */
export function LessonsSidebar() {
  useLessonTaskWatcher();
  const s = useLessons();
  if (!s.open)
    return (
      <aside className="lessons is-collapsed">
        <button className="lessons-tab" onClick={() => s.setOpen(true)} title="Show lessons">
          <Icon.book />
          <span>Lessons</span>
        </button>
      </aside>
    );
  const lesson = lessons[s.lessonIdx];
  const step = lesson?.steps[s.stepIdx];
  if (!lesson || !step)
    return (
      <aside className="lessons">
        <div className="lessons-body">
          <p>No lessons yet.</p>
        </div>
      </aside>
    );

  const Body = step.body;
  const quizKey = `${lesson.id}/${s.stepIdx}`;
  const chosen = s.quizAnswers[quizKey];
  const objectivesDone = (l: typeof lesson, i: number) => {
    const st = l.steps[i];
    const tasksOk = (st.tasks ?? []).every((t) => s.doneTasks[`${l.id}/${i}/${t.id}`]);
    const quizOk = !st.quiz || s.quizAnswers[`${l.id}/${i}`] === st.quiz.answer;
    return tasksOk && quizOk;
  };
  const stepDone = (i: number) => {
    const st = lesson.steps[i];
    return objectivesDone(lesson, i) && (!!st.tasks?.length || !!st.quiz || i < s.stepIdx);
  };
  const lessonDone = (li: number) => lessons[li].steps.every((_, i) => objectivesDone(lessons[li], i));
  const tasks = step.tasks ?? [];
  const allTasksDone = tasks.length > 0 && tasks.every((t) => s.doneTasks[`${lesson.id}/${s.stepIdx}/${t.id}`]);
  const currentDone = objectivesDone(lesson, s.stepIdx);
  const isLast = s.lessonIdx === lessons.length - 1 && s.stepIdx === lesson.steps.length - 1;
  const isLastStep = s.stepIdx === lesson.steps.length - 1;

  const pickLesson = (el: HTMLElement) =>
    openMenu(
      el,
      courses.flatMap((c) => {
        const inCourse = lessons.map((l, i) => ({ l, i })).filter(({ l }) => courseOf(l) === c.id);
        if (!inCourse.length) return [];
        return [
          { header: c.title },
          ...inCourse.map(({ l, i }) => ({
            label: (
              <>
                <span className="lessons-picker-num">{String(l.order).padStart(2, "0")}</span> {l.title}
              </>
            ),
            hint: lessonDone(i) ? "✓" : undefined,
            onClick: () => s.go(i, 0),
          })),
        ];
      }),
    );

  return (
    <aside className="lessons" aria-label="Lessons">
      <header className="lessons-head">
        <button className="lessons-picker" onClick={(e) => pickLesson(e.currentTarget)} title="Choose a lesson">
          <span className="lessons-picker-coursetag">{courseTitle(lesson)}</span>
          <span className="lessons-picker-num">{String(lesson.order).padStart(2, "0")}</span>
          <span className="lessons-picker-title">{lesson.title}</span>
          <Icon.chevronDown />
        </button>
        <IconButton label="Hide lessons" icon={<Icon.chevronRight />} onClick={() => s.setOpen(false)} />
      </header>
      <div className="lessons-steps" role="tablist" aria-label="Steps">
        {lesson.steps.map((st, i) => (
          <button
            key={i}
            title={`${i + 1}. ${st.title}`}
            aria-label={`Step ${i + 1}: ${st.title}`}
            className={i === s.stepIdx ? "is-current" : stepDone(i) ? "is-done" : ""}
            onClick={() => s.go(s.lessonIdx, i)}
          />
        ))}
      </div>
      <div className="lessons-body" key={quizKey}>
        <p className="lessons-progress">
          Step {s.stepIdx + 1} of {lesson.steps.length}
        </p>
        <h2>{step.title}</h2>
        <Body />
        {tasks.length ? (
          <ul className="lessons-tasks">
            <li className="lessons-tasks-title">Your turn</li>
            {tasks.map((t) => {
              const done = !!s.doneTasks[`${lesson.id}/${s.stepIdx}/${t.id}`];
              return (
                <li key={t.id} className={done ? "is-done" : ""}>
                  <span className="check">{done ? <Icon.check /> : null}</span>
                  <span>
                    <span className="lessons-task-text">{t.text}</span>
                    {t.hint && !done && <span className="lessons-task-hint">{t.hint}</span>}
                  </span>
                </li>
              );
            })}
            {allTasksDone && (
              <li className="lessons-alldone">
                <Icon.sparkle /> {currentDone
                  ? `Done! ${isLast ? "That was the last step." : "Press Next to continue."}`
                  : "Tasks done. Try the quick check."}
              </li>
            )}
          </ul>
        ) : null}
        {step.quiz && (
          <div className="quiz">
            <p className="quiz-label">Quick check</p>
            <p className="quiz-q">{step.quiz.question}</p>
            {step.quiz.options.map((o, i) => {
              const right = i === step.quiz!.answer;
              const cls = chosen === i ? (right ? " is-right" : " is-wrong") : "";
              return (
                <button key={i} className={`quiz-option${cls}`} onClick={() => s.answer(quizKey, i)}>
                  <span>{o}</span>
                  {chosen === i && (right ? <Icon.checkCircle /> : <Icon.xCircle />)}
                </button>
              );
            })}
            {chosen !== undefined && (
              <div className="quiz-explain">
                {chosen === step.quiz.answer ? <strong>Right. </strong> : <strong>Not quite. </strong>}
                {step.quiz.explain}
              </div>
            )}
          </div>
        )}
      </div>
      <footer className="lessons-nav">
        <Button variant="ghost" icon={<Icon.chevronLeft />} onClick={s.prev} disabled={s.lessonIdx === 0 && s.stepIdx === 0}>
          Back
        </Button>
        <span className="lessons-nav-count">
          {s.stepIdx + 1} / {lesson.steps.length}
        </span>
        <Button variant={currentDone ? "primary" : "secondary"} trailing={<Icon.chevronRight />} onClick={s.next} disabled={isLast}>
          {isLastStep && !isLast ? "Next lesson" : "Next"}
        </Button>
      </footer>
    </aside>
  );
}
