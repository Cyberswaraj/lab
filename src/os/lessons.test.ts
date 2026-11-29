import { get, set } from "idb-keyval";
import { beforeEach, expect, it, vi } from "vitest";
import { login, os } from "./api";
import { builtinLessonApps } from "./builtin-lesson-apps";
import { useLessons } from "./lessons";
import { useUsers } from "./profiles";
import { LESSONS_APP, appById, lessons, workspaceAppIds } from "./registry";
import { useSystem } from "./store";

vi.mock("idb-keyval", () => {
  const data = new Map<string, unknown>();
  return {
    get: async (key: string) => structuredClone(data.get(key)),
    set: async (key: string, value: unknown) => { data.set(key, structuredClone(value)); },
  };
});

const lesson = lessons.findIndex((l) => l.id === "nostr-01-identity");
const identity = "nostr-01-identity/1/identity";
const quiz = "nostr-01-identity/0";

beforeEach(async () => {
  await Promise.all([useLessons.persist.rehydrate(), useSystem.persist.rehydrate(), useUsers.persist.rehydrate()]);
});

it("isolates tasks and quiz answers on switch, logout, and hydration", async () => {
  os.createUser({ name: "Alpha", username: "alpha" });
  os.createUser({ name: "Beta", username: "beta" });
  expect(login("alpha")).toBe(true);
  useLessons.getState().go(lesson, 1);
  useLessons.getState().markTask(identity);
  useLessons.getState().answer(quiz, 0);

  await os.switchProfile("beta");
  expect(useLessons.getState()).toMatchObject({ lessonIdx: 0, stepIdx: 0, doneTasks: {}, quizAnswers: {} });
  expect(useLessons.getState().doneTasks[identity]).toBeUndefined();
  expect(useLessons.getState().quizAnswers[quiz]).toBeUndefined();
  useLessons.getState().answer(quiz, 1);

  await os.logout();
  expect(useLessons.getState().doneTasks).toEqual({});
  useLessons.getState().markTask(identity);
  const persisted = await get("lab:lessons");
  expect(persisted).toMatchObject({ state: { byProfile: {
    alpha: { doneTasks: { [identity]: true }, quizAnswers: { [quiz]: 0 } },
    beta: { doneTasks: {}, quizAnswers: { [quiz]: 1 } },
  } } });
  await useLessons.persist.rehydrate();
  expect(login("alpha")).toBe(true);
  expect(useLessons.getState()).toMatchObject({ lessonIdx: lesson, stepIdx: 1, doneTasks: { [identity]: true }, quizAnswers: { [quiz]: 0 } });
});

it("migrates v1 without assigning shared progress to anyone", async () => {
  await os.logout();
  await set("lab:lessons", { version: 1, state: {
    lessonIdx: lesson, stepIdx: 1, doneTasks: { [identity]: true }, quizAnswers: { [quiz]: 0 }, open: false,
  } });
  await useLessons.persist.rehydrate();
  expect(useLessons.getState().open).toBe(false);
  for (const profile of ["alpha", "beta"]) {
    useSystem.getState().setProfile(profile);
    expect(useLessons.getState()).toMatchObject({ lessonIdx: 0, stepIdx: 0, doneTasks: {}, quizAnswers: {} });
  }
  expect(await get("lab:lessons")).toEqual({ version: 3, state: { byProfile: {}, open: false } });
});

it("restores a v2 profile's lesson and evidence and saves the stable lesson ID", async () => {
  await os.logout();
  await set("lab:lessons", { version: 2, state: { open: true, byProfile: {
    alpha: { lessonIdx: 11, stepIdx: 1, doneTasks: { [identity]: true }, quizAnswers: { [quiz]: 0 } },
  } } });
  await useLessons.persist.rehydrate();
  expect(login("alpha")).toBe(true);
  expect(useLessons.getState()).toMatchObject({
    workspace: "lesson", lessonId: "nostr-01-identity", lessonIdx: lesson, stepIdx: 1,
    doneTasks: { [identity]: true }, quizAnswers: { [quiz]: 0 },
  });
  useLessons.getState().setWorkspace("free");
  expect(await get("lab:lessons")).toMatchObject({ state: { byProfile: { alpha: {
    workspace: "free", lessonId: "nostr-01-identity", stepIdx: 1, doneTasks: { [identity]: true },
  } } } });
  await os.logout();
});

it("uses the persisted lesson ID when an old index points to a different lesson", async () => {
  await os.logout();
  await set("lab:lessons", { version: 2, state: { open: true, byProfile: {
    alpha: { lessonIdx: 0, lessonId: "nostr-01-identity", workspace: "lesson", stepIdx: 1, doneTasks: {}, quizAnswers: {} },
  } } });
  await useLessons.persist.rehydrate();
  expect(login("alpha")).toBe(true);
  expect(useLessons.getState()).toMatchObject({ lessonIdx: lesson, stepIdx: 1 });
  await os.logout();
});

it("migrates literal pre-workspace v2 Seed words and Nostr positions", async () => {
  await os.logout();
  await set("lab:lessons", { version: 2, state: { open: true, byProfile: {
    alpha: { lessonIdx: 9, stepIdx: 3, doneTasks: {}, quizAnswers: {} },
    beta: { lessonIdx: 11, stepIdx: 1, doneTasks: {}, quizAnswers: {} },
  } } });
  await useLessons.persist.rehydrate();
  expect(login("alpha")).toBe(true);
  expect(useLessons.getState()).toMatchObject({ lessonId: "10-seed-words", stepIdx: 3, workspace: "lesson" });
  await os.switchProfile("beta");
  expect(useLessons.getState()).toMatchObject({ lessonIdx: lesson, lessonId: "nostr-01-identity", stepIdx: 1 });
  await os.logout();
});

it("resolves the built-in workspace mappings to registered apps", () => {
  for (const [id, toolIds] of Object.entries(builtinLessonApps)) {
    const index = lessons.findIndex((l) => l.id === id);
    expect(index, id).toBeGreaterThanOrEqual(0);
    expect(workspaceAppIds("lesson", index)).toEqual(new Set([LESSONS_APP, ...toolIds]));
    for (const app of toolIds) expect(appById(app), app).toBeDefined();
  }
  expect(workspaceAppIds("courses", lesson)).toEqual(new Set([LESSONS_APP]));
  expect(workspaceAppIds("free", lesson)).toBeNull();
});
