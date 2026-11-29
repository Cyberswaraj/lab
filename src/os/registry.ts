import { builtinLessonApps } from "./builtin-lesson-apps";
import { courseIndex } from "./courses";
import type { AppManifest, CommandManifest, FileTypeHandler, Lesson, SiteManifest } from "./types";

/*
 * Plug-in registries. Everything is discovered by file location, so adding an app, site, command, file type or
 * lesson never means editing a shared list:
 *
 *   src/apps/<id>/index.tsx          default export AppManifest
 *   src/sites/<host>/index.tsx       default export SiteManifest
 *   src/commands/<name>.ts           default export CommandManifest | CommandManifest[]
 *   src/filetypes/<id>.tsx           default export FileTypeHandler | FileTypeHandler[]
 *   src/lessons/<NN-slug>/index.tsx  default export Lesson
 *
 * Test files (*.test.ts / *.test.tsx) are never picked up.
 * (also: src/apps/<id>/filetypes.tsx and src/apps/<id>/commands.ts are picked up, so an app can ship its own.)
 */

type Mod<T> = { default: T | T[] };
const flat = <T,>(mods: Record<string, Mod<T>>): T[] =>
  Object.values(mods).flatMap((m) => (Array.isArray(m.default) ? m.default : [m.default]));

export const apps: AppManifest[] = flat<AppManifest>(
  import.meta.glob("../apps/*/index.tsx", { eager: true }),
).sort((a, b) => (a.order ?? 100) - (b.order ?? 100));

export const sites: SiteManifest[] = flat<SiteManifest>(import.meta.glob("../sites/*/index.tsx", { eager: true }));

export const commands: CommandManifest[] = flat<CommandManifest>({
  ...import.meta.glob(["../commands/*.ts", "!../commands/*.test.ts"], { eager: true }),
  ...import.meta.glob(["../apps/*/commands.ts"], { eager: true }),
});

export const fileTypes: FileTypeHandler[] = flat<FileTypeHandler>({
  ...import.meta.glob(["../filetypes/*.tsx", "!../filetypes/*.test.tsx"], { eager: true }),
  ...import.meta.glob("../apps/*/filetypes.tsx", { eager: true }),
}).sort((a, b) => b.priority - a.priority);

/** All lessons: by course (os/courses.ts), then by order within the course. */
export const lessons: Lesson[] = flat<Lesson>(import.meta.glob("../lessons/*/index.tsx", { eager: true })).sort(
  (a, b) => courseIndex(a) - courseIndex(b) || a.order - b.order,
);

export const appById = (id: string) => apps.find((a) => a.id === id);
export const LESSONS_APP = "lessons";

/** Guided workspaces pin only lesson tools. An undeclared list means no extra tools. */
export function workspaceAppIds(mode: "courses" | "lesson" | "free", lessonIdx: number): ReadonlySet<string> | null {
  if (mode === "free") return null;
  const lesson = mode === "lesson" ? lessons[lessonIdx] : undefined;
  return new Set([LESSONS_APP, ...(lesson ? lesson.apps ?? builtinLessonApps[lesson.id] ?? [] : [])]);
}

export const siteByHost = (host: string) => sites.find((s) => s.host === host);
export const commandByName = (name: string) => commands.find((c) => c.name === name);
export const fileTypeFor = (path: string, data: Uint8Array) => fileTypes.find((t) => t.match(path, data));
