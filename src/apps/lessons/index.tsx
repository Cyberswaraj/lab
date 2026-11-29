import { useEffect, useState } from "react";
import { courseOf, courses, courseTitle } from "../../os/courses";
import { useLessons } from "../../os/lessons";
import { lessons } from "../../os/registry";
import type { AppManifest, AppProps } from "../../os/types";
import { Button, Icon, openMenu } from "../../os/ui/kit";

function LessonsApp({ args, close }: AppProps) {
  const s = useLessons();
  const [showCourses, setShowCourses] = useState(false);
  useEffect(() => {
    if (args.view === "lesson" || args.view === "courses") setShowCourses(args.view === "courses");
  }, [args]);
  const lesson = s.lessonId ? lessons[s.lessonIdx] : undefined;
  const step = lesson?.steps[s.stepIdx];
  const startLesson = (li: number, si: number) => {
    s.go(li, si);
    s.setWorkspace("lesson");
    setShowCourses(false);
  };

  if (showCourses || s.workspace === "courses" || !lesson || !step)
    return (
      <div className="lessons" aria-label="Lessons">
        <div className="lessons-body lessons-courses">
          <p className="lessons-progress">Cyberswaraj Lab</p>
          <h2>Choose a course</h2>
          <p>Work through a course with only the apps you need, or open up the whole desktop in Free Play.</p>
          <div className="lessons-course-list">
            {courses.map((c) => {
              const first = lessons.findIndex((l) => courseOf(l) === c.id);
              if (first < 0) return null;
              const count = lessons.filter((l) => courseOf(l) === c.id).length;
              const resume = lesson && step && courseOf(lesson) === c.id;
              return (
                <button key={c.id} className="lessons-course" aria-label={c.title} onClick={() => resume ? startLesson(s.lessonIdx, s.stepIdx) : startLesson(first, 0)}>
                  <Icon.book /> <strong>{c.title}</strong>
                  <span>{count} {count === 1 ? "lesson" : "lessons"}</span> <Icon.chevronRight />
                </button>
              );
            })}
          </div>
          {!lesson && <p>Helping on a second user account? Choose Free Play to open the app for the exercise.</p>}
          <div className="lessons-course-actions">
            {lesson && step && <Button variant="primary" onClick={() => startLesson(s.lessonIdx, s.stepIdx)}>Resume lesson</Button>}
            <Button variant="ghost" onClick={() => {
              s.setWorkspace("free");
              close();
            }}>Free Play</Button>
          </div>
        </div>
      </div>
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
  const course = courseOf(lesson);
  const previous = lessons[s.lessonIdx - 1];
  const next = lessons[s.lessonIdx + 1];
  const atCourseStart = s.stepIdx === 0 && (!previous || courseOf(previous) !== course);
  const isLastStep = s.stepIdx === lesson.steps.length - 1;
  const atCourseEnd = isLastStep && (!next || courseOf(next) !== course);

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
    <div className="lessons" aria-label="Lessons">
      <header className="lessons-head">
        <button className="lessons-picker" onClick={(e) => pickLesson(e.currentTarget)} title="Choose a lesson">
          <span className="lessons-picker-coursetag">{courseTitle(lesson)}</span>
          <span className="lessons-picker-num">{String(lesson.order).padStart(2, "0")}</span>
          <span className="lessons-picker-title">{lesson.title}</span>
          <Icon.chevronDown />
        </button>
        <Button variant="ghost" onClick={() => s.setWorkspace("courses")}>Courses</Button>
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
                  ? `Done! ${atCourseEnd ? "That was the last step." : "Press Next to continue."}`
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
        <Button variant="ghost" icon={<Icon.chevronLeft />} onClick={s.prev} disabled={atCourseStart}>
          Back
        </Button>
        <span className="lessons-nav-count">
          {s.stepIdx + 1} / {lesson.steps.length}
        </span>
        <Button variant={currentDone ? "primary" : "secondary"} trailing={<Icon.chevronRight />} onClick={atCourseEnd ? () => s.setWorkspace("courses") : s.next}>
          {atCourseEnd ? "Finish course" : isLastStep ? "Next lesson" : "Next"}
        </Button>
      </footer>
    </div>
  );
}

export default {
  id: "lessons",
  name: "Lessons",
  icon: <Icon.book />,
  component: LessonsApp,
  singleInstance: true,
  defaultSize: { width: 472, height: 680 },
  defaultPlacement: "right",
  order: 0,
} satisfies AppManifest;
