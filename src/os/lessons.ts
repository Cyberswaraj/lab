import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Opened } from "../apps/mail/keys";
import { ownerOf, sameAddress, useMail, type StoredMail } from "../apps/mail/store";
import { useWallet } from "../apps/wallet/store";
import { bus } from "./bus";
import { courseOf } from "./courses";
import { idbStorage } from "./persist";
import { listProfiles } from "./profiles";
import { lessons } from "./registry";
import { useSystem } from "./store";
import type { Profile, ProfileId } from "./types";

export type WorkspaceMode = "courses" | "lesson" | "free";

interface LessonProgress {
  lessonIdx: number;
  lessonId?: string; // stable if a course or lesson is inserted before this one
  workspace: WorkspaceMode;
  stepIdx: number;
  doneTasks: Record<string, true>; // `${lessonId}/${stepIdx}/${taskId}`
  quizAnswers: Record<string, number>; // `${lessonId}/${stepIdx}` -> chosen option
  mailExercise?: { partner: ProfileId; plain?: string; encrypted?: string; signed?: string };
  walletRecovery?: { partner: ProfileId; sourceCreated: number; startedAt: number };
}

interface SavedLessons {
  byProfile: Record<ProfileId, LessonProgress>;
  open: boolean; // legacy browser-wide auto-open preference
}

/** Active profile's progress, projected from the persisted per-profile records. */
interface LessonState extends SavedLessons, LessonProgress {
  go(lessonIdx: number, stepIdx: number): void;
  next(): void;
  prev(): void;
  markTask(key: string): void;
  answer(key: string, option: number): void;
  setWorkspace(workspace: WorkspaceMode): void;
}

const freshProgress = (): LessonProgress => ({
  lessonIdx: 0, lessonId: undefined, workspace: "courses", stepIdx: 0, doneTasks: {}, quizAnswers: {}, mailExercise: undefined, walletRecovery: undefined,
});
// Version 2 originally stored positions in this exact order, before courses moved or inserted lessons.
const legacyV2Order = [
  "01-welcome", "02-toy-hash", "03-sha256", "04-torrents", "05-checking-downloads",
  "06-symmetric-encryption", "07-key-pairs", "08-encrypted-mail", "09-signatures",
  "10-seed-words", "11-towards-nostr", "nostr-01-identity", "nostr-02-relays",
  "nostr-03-chirp", "nostr-04-flock", "nostr-05-under-the-hood", "nostr-06-filters",
  "nostr-07-command-line", "nostr-08-follows",
];

function progressFor({ byProfile, open }: SavedLessons, id: ProfileId): LessonProgress {
  const saved = id && Object.hasOwn(byProfile, id) ? byProfile[id] : undefined;
  if (!saved) return freshProgress();
  const stableIndex = saved.lessonId ? lessons.findIndex((l) => l.id === saved.lessonId) : -1;
  const lessonIdx = stableIndex >= 0 ? stableIndex : saved.lessonIdx;
  return {
    ...freshProgress(), ...saved, lessonIdx,
    lessonId: saved.lessonId || !saved.workspace ? lessons[lessonIdx]?.id : undefined,
    workspace: saved.workspace ?? (open === false ? "free" : "lesson"),
  };
}

function updateProgress(profile: ProfileId, patch: (p: LessonProgress) => Partial<LessonProgress>) {
  useLessons.setState((s) => {
    const current = progressFor(s, profile);
    const progress = { ...current, ...patch(current) };
    const byProfile = { ...s.byProfile, [profile]: progress };
    return profile === useSystem.getState().profile ? { ...progress, byProfile } : { byProfile };
  });
}

export const useLessons = create<LessonState>()(
  persist(
    (_set, get) => {
      const update = (patch: (p: LessonProgress) => Partial<LessonProgress>) => {
        const profile = useSystem.getState().profile;
        if (!profile) return false;
        updateProgress(profile, patch);
        return true;
      };
      return {
        ...freshProgress(),
        byProfile: {},
        open: true,
        go: (lessonIdx, stepIdx) => {
          const l = lessons[lessonIdx];
          if (!l?.steps[stepIdx]) return;
          if (update((p) => ({ lessonIdx, lessonId: l.id, stepIdx, workspace: p.workspace === "courses" ? "lesson" : p.workspace })))
            bus.emit({ type: "lesson:step", lesson: l.id, step: stepIdx });
        },
        next: () => {
          const { lessonIdx, stepIdx, go } = get();
          const l = lessons[lessonIdx];
          if (!l) return;
          if (stepIdx + 1 < l.steps.length) go(lessonIdx, stepIdx + 1);
          else if (lessons[lessonIdx + 1] && courseOf(lessons[lessonIdx + 1]) === courseOf(l)) go(lessonIdx + 1, 0);
        },
        prev: () => {
          const { lessonIdx, stepIdx, go } = get();
          if (stepIdx > 0) go(lessonIdx, stepIdx - 1);
          else if (lessonIdx > 0 && courseOf(lessons[lessonIdx - 1]) === courseOf(lessons[lessonIdx]))
            go(lessonIdx - 1, lessons[lessonIdx - 1].steps.length - 1);
        },
        markTask: (key) => update((s) => ({ doneTasks: { ...s.doneTasks, [key]: true } })),
        answer: (key, option) => update((s) => ({ quizAnswers: { ...s.quizAnswers, [key]: option } })),
        setWorkspace: (workspace) => update(() => ({ workspace })),
      };
    },
    {
      name: "lab:lessons",
      storage: idbStorage(),
      version: 3,
      partialize: ({ byProfile, open }): SavedLessons => ({ byProfile, open }),
      migrate: (saved, version): SavedLessons => {
        const open = (saved as Partial<SavedLessons> | null)?.open !== false;
        // Version 1 did not store the owner of shared progress.
        if (version < 2) return { byProfile: {}, open };
        const profiles = (saved as Partial<SavedLessons> | null)?.byProfile ?? {};
        const byProfile = Object.fromEntries(Object.entries(profiles).map(([id, p]) => {
          if (p.workspace) return [id, p];
          const lessonId = p.lessonId ?? legacyV2Order[p.lessonIdx];
          return [id, { ...p, lessonId, workspace: open && lessonId ? "lesson" : open ? "courses" : "free" }];
        }));
        return { byProfile, open };
      },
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

const MAIL_LESSON = "08-encrypted-mail";
const onStep = (p: LessonProgress, lesson: string, step: number) =>
  lessons[p.lessonIdx]?.id === lesson && p.stepIdx === step;
const credit = (p: LessonProgress, lesson: string, step: number, ...ids: string[]) => {
  const doneTasks = { ...p.doneTasks };
  for (const id of ids) doneTasks[`${lesson}/${step}/${id}`] = true;
  return { doneTasks };
};

const active = (id: ProfileId) => id === useSystem.getState().profile;
const storedMail = (m: StoredMail) => !m.system && useMail.getState().messages.includes(m);

/** Called after delivery, not from the public event bus. The first qualifying send names the partner. */
export function recordLessonMailSent(sender: Profile, m: StoredMail) {
  if (!active(sender.id) || !sameAddress(m.from, sender.email) || !storedMail(m)) return;
  const receiver = ownerOf(m.to, listProfiles());
  if (!receiver || receiver.id === sender.id) return;
  const p = useLessons.getState();
  const step = p.stepIdx;
  if (!onStep(p, MAIL_LESSON, step) || (p.mailExercise && p.mailExercise.partner !== receiver.id)) return;
  const exercise = p.mailExercise ?? { partner: receiver.id };
  const record = (payload: "plain" | "encrypted" | "signed", ...tasks: string[]) =>
    updateProgress(sender.id, (current) => ({
      ...credit(current, MAIL_LESSON, step, ...tasks),
      mailExercise: { ...exercise, [payload]: m.id },
    }));
  if (step === 1 && m.kind === "plain" && !m.signed) record("plain", "plain");
  // A successful encrypted send already proves that Mail has the recipient's public key.
  if (step === 3 && m.kind === "encrypted") record("encrypted", "fetch", "enc");
  if (step === 5 && m.signed) record("signed", "signed");
}

export function recordLessonMailServerView(viewer: Profile, m: StoredMail) {
  if (!active(viewer.id) || !storedMail(m)) return;
  const p = useLessons.getState();
  if (onStep(p, MAIL_LESSON, 1) && p.mailExercise?.plain === m.id)
    updateProgress(viewer.id, (current) => credit(current, MAIL_LESSON, 1, "server"));
  if (onStep(p, MAIL_LESSON, 3) && p.mailExercise?.encrypted === m.id)
    updateProgress(viewer.id, (current) => credit(current, MAIL_LESSON, 3, "seen"));
}

/** Only a successful reader operation on the designated payload can credit its sender. */
export function recordLessonMailRead(reader: Profile, m: StoredMail, result: Opened) {
  if (!active(reader.id) || !sameAddress(m.to, reader.email) || !storedMail(m)) return;
  const sender = ownerOf(m.from, listProfiles());
  if (!sender || sender.id === reader.id) return;
  const p = progressFor(useLessons.getState(), sender.id);
  const exercise = p.mailExercise;
  if (exercise?.partner !== reader.id) return;
  if (onStep(p, MAIL_LESSON, 4) && m.kind === "encrypted" && exercise.encrypted === m.id)
    updateProgress(sender.id, (current) => credit(current, MAIL_LESSON, 4, "dec"));
  if (onStep(p, MAIL_LESSON, 5) && m.signed && exercise.signed === m.id && result.sig.state === "good")
    updateProgress(sender.id, (current) => credit(current, MAIL_LESSON, 5, "verify"));
}

const WALLET_LESSON = "10-seed-words";
const RECOVERY_STEP = 3;
export const walletRecoveryTask = `${WALLET_LESSON}/${RECOVERY_STEP}/restore`;

export function chooseWalletRecoveryUser(partner: ProfileId) {
  const learner = useSystem.getState().profile;
  const p = useLessons.getState();
  const wallet = learner && useWallet.getState().wallets[learner];
  if (!wallet || !onStep(p, WALLET_LESSON, RECOVERY_STEP) || p.doneTasks[walletRecoveryTask]) return;
  if (partner && (partner === learner || !listProfiles().some((u) => u.id === partner))) return;
  updateProgress(learner, () => ({
    walletRecovery: partner ? { partner, sourceCreated: wallet.created, startedAt: Date.now() } : undefined,
  }));
}

/** The learner checks just their designated recovery user. No words enter lesson state or events. */
export function checkWalletRecovery(): boolean {
  const learner = useSystem.getState().profile;
  const p = useLessons.getState();
  const recovery = p.walletRecovery;
  if (!learner || !recovery || learner === recovery.partner || !onStep(p, WALLET_LESSON, RECOVERY_STEP)) return false;
  const { wallets } = useWallet.getState();
  const source = wallets[learner];
  const restored = wallets[recovery.partner];
  if (!source || source.created !== recovery.sourceCreated || !restored?.restored ||
      restored.created <= recovery.startedAt || source.mnemonic !== restored.mnemonic) return false;
  updateProgress(learner, (current) => credit(current, WALLET_LESSON, RECOVERY_STEP, "restore"));
  return true;
}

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
          if (!doneTasks[key] && task.done?.(event)) markTask(key);
        }
      }),
    [],
  );
}
