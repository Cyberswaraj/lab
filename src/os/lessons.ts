import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { bus } from "./bus";
import { idbStorage } from "./persist";
import { lessons } from "./registry";
import { useSystem } from "./store";
import type { ProfileId } from "./types";

interface LessonProgress {
  lessonIdx: number;
  stepIdx: number;
  doneTasks: Record<string, true>; // `${lessonId}/${stepIdx}/${taskId}`
  quizAnswers: Record<string, number>; // `${lessonId}/${stepIdx}` -> chosen option
}

interface SavedLessons {
  byProfile: Record<ProfileId, LessonProgress>;
  open: boolean; // browser-wide sidebar preference
}

/** Active profile's progress, projected from the persisted per-profile records. */
interface LessonState extends SavedLessons, LessonProgress {
  go(lessonIdx: number, stepIdx: number): void;
  next(): void;
  prev(): void;
  markTask(key: string): void;
  answer(key: string, option: number): void;
  setOpen(open: boolean): void;
}

const freshProgress = (): LessonProgress => ({ lessonIdx: 0, stepIdx: 0, doneTasks: {}, quizAnswers: {} });
const progressFor = ({ byProfile }: SavedLessons, id: ProfileId) =>
  id && Object.hasOwn(byProfile, id) ? byProfile[id] : freshProgress();

export const useLessons = create<LessonState>()(
  persist(
    (set, get) => {
      const update = (patch: (p: LessonProgress) => Partial<LessonProgress>) => {
        const profile = useSystem.getState().profile;
        if (!profile) return false;
        set((s) => {
          const current = progressFor(s, profile);
          const progress = { ...current, ...patch(current) };
          return { ...progress, byProfile: { ...s.byProfile, [profile]: progress } };
        });
        return true;
      };
      return {
        ...freshProgress(),
        byProfile: {},
        open: true,
        go: (lessonIdx, stepIdx) => {
          if (!update(() => ({ lessonIdx, stepIdx }))) return;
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
        markTask: (key) => update((s) => ({ doneTasks: { ...s.doneTasks, [key]: true } })),
        answer: (key, option) => update((s) => ({ quizAnswers: { ...s.quizAnswers, [key]: option } })),
        setOpen: (open) => set({ open }),
      };
    },
    {
      name: "lab:lessons",
      storage: idbStorage(),
      version: 2,
      partialize: ({ byProfile, open }): SavedLessons => ({ byProfile, open }),
      // v1 combined every user's work without storing its owner. Only keep the browser-wide display preference.
      migrate: (saved, version) => version < 2
        ? { byProfile: {}, open: (saved as { open?: boolean } | null)?.open !== false }
        : saved as SavedLessons,
      merge: (saved, current) => {
        const persisted = saved as Partial<SavedLessons> | undefined;
        const next = { ...current, byProfile: persisted?.byProfile ?? current.byProfile, open: persisted?.open ?? current.open };
        return { ...next, ...progressFor(next, useSystem.getState().profile) };
      },
    },
  ),
);

useSystem.subscribe(({ profile }, prev) => {
  if (profile !== prev.profile) useLessons.setState((s) => progressFor(s, profile));
});

/** Watches the event bus and ticks off tasks of the current step. Mount once. */
export function useLessonTaskWatcher() {
  useEffect(
    () =>
      bus.on((event) => {
        const { profile } = useSystem.getState();
        if (!profile) return;
        // Background downloads may write a previous user's files after the session switches.
        if ((event.type === "fs:written" || event.type === "fs:removed") &&
          (event.profile !== profile || (event.path.startsWith("/home/") && !event.path.startsWith(`/home/${profile}/`)))) return;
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
