import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { bus } from "./bus";
import { idbStorage } from "./persist";
import { lessons } from "./registry";

/** Lesson progress: current lesson/step, completed tasks, answered quizzes. Persisted. */
interface LessonState {
  lessonIdx: number;
  stepIdx: number;
  doneTasks: Record<string, true>; // `${lessonId}/${stepIdx}/${taskId}`
  quizAnswers: Record<string, number>; // `${lessonId}/${stepIdx}` -> chosen option
  open: boolean; // sidebar expanded
  go(lessonIdx: number, stepIdx: number): void;
  next(): void;
  prev(): void;
  markTask(key: string): void;
  answer(key: string, option: number): void;
  setOpen(open: boolean): void;
}

export const useLessons = create<LessonState>()(
  persist(
    (set, get) => ({
      lessonIdx: 0,
      stepIdx: 0,
      doneTasks: {},
      quizAnswers: {},
      open: true,
      go: (lessonIdx, stepIdx) => {
        set({ lessonIdx, stepIdx });
        const l = lessons[lessonIdx];
        if (l) bus.emit({ type: "lesson:step", lesson: l.id, step: stepIdx });
      },
      next: () => {
        const { lessonIdx, stepIdx, go } = get();
        const l = lessons[lessonIdx];
        if (!l) return;
        if (stepIdx + 1 < l.steps.length) go(lessonIdx, stepIdx + 1);
        else if (lessonIdx + 1 < lessons.length) go(lessonIdx + 1, 0);
      },
      prev: () => {
        const { lessonIdx, stepIdx, go } = get();
        if (stepIdx > 0) go(lessonIdx, stepIdx - 1);
        else if (lessonIdx > 0) go(lessonIdx - 1, lessons[lessonIdx - 1].steps.length - 1);
      },
      markTask: (key) => set((s) => ({ doneTasks: { ...s.doneTasks, [key]: true } })),
      answer: (key, option) => set((s) => ({ quizAnswers: { ...s.quizAnswers, [key]: option } })),
      setOpen: (open) => set({ open }),
    }),
    {
      name: "lab:lessons",
      storage: idbStorage(),
      version: 1,
      partialize: (s) => ({ lessonIdx: s.lessonIdx, stepIdx: s.stepIdx, doneTasks: s.doneTasks, quizAnswers: s.quizAnswers, open: s.open }) as LessonState,
    },
  ),
);

/** Watches the event bus and ticks off tasks of the current step. Mount once. */
export function useLessonTaskWatcher() {
  useEffect(
    () =>
      bus.on((event) => {
        const { lessonIdx, stepIdx, doneTasks, markTask } = useLessons.getState();
        const lesson = lessons[lessonIdx];
        const step = lesson?.steps[stepIdx];
        for (const task of step?.tasks ?? []) {
          const key = `${lesson.id}/${stepIdx}/${task.id}`;
          if (!doneTasks[key] && task.done(event)) markTask(key);
        }
      }),
    [],
  );
}
