import { useEffect, useLayoutEffect, useMemo, useState, type MouseEvent as RMouseEvent, type ReactNode } from "react";
import { os, useFiles, useProfile, useProfiles, useToasts } from "../api";
import { useHydrated } from "../boot";
import { useLessons, useLessonTaskWatcher } from "../lessons";
import { resetLab } from "../persist";
import { LESSONS_APP, apps, appById, workspaceAppIds } from "../registry";
import { useSystem } from "../store";
import { activeWindowId, useWindows } from "../windows";
import type { AppManifest } from "../types";
import { Avatar, Icon, dialog, fileIcon, openMenu, type MenuItem } from "./kit";
import { LoginScreen, Logo, openCreateUserDialog } from "./Login";
import { OverlayLayer } from "./overlays";
import { ThemeToggle } from "./ThemeToggle";
import { Window } from "./Window";
import "../../styles/kit.css";
import "../../styles/login.css";

/* The shell: top bar, desktop (icons + windows), dock, and toasts. Login screen until someone logs in. */

export function Shell() {
  const ready = useHydrated();
  const profile = useSystem((s) => s.profile);
  let body;
  if (!ready)
    body = (
      <div className="boot">
        <Logo size={44} />
      </div>
    );
  else if (!profile) body = <LoginScreen />;
  else body = <Desktop key={profile} />;
  return (
    <>
      {body}
      <Toasts />
      <OverlayLayer />
      <div className="narrow-notice">
        <Logo size={40} />
        <p>The lab needs a wider screen. Use a laptop, or make this window wider.</p>
      </div>
    </>
  );
}

const selListeners = new Set<(v: string | null) => void>();
const setDesktopSel = (v: string | null) => selListeners.forEach((l) => l(v));

function Desktop() {
  useLessonTaskWatcher();
  const windows = useWindows((s) => s.windows);
  const mode = useLessons((s) => s.workspace);
  const lessonIdx = useLessons((s) => s.lessonIdx);
  const scope = useMemo(() => workspaceAppIds(mode, lessonIdx), [mode, lessonIdx]);
  const launchers = apps.filter((a) => a.inDock !== false && (!scope || scope.has(a.id)));
  const active = activeWindowId(windows);
  const hasUnsavedDocuments = windows.some((w) => !!w.unsavedDocument);
  useLayoutEffect(() => {
    useWindows.getState().parkExcept(scope);
  }, [scope]);
  useEffect(() => {
    const state = useLessons.getState();
    if (state.workspace !== "free" && state.open && !useWindows.getState().windows.some((w) => w.appId === LESSONS_APP))
      os.openApp(LESSONS_APP);
  }, []);
  useEffect(() => {
    if (!hasUnsavedDocuments) return;
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!useWindows.getState().windows.some((w) => !!w.unsavedDocument)) return;
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [hasUnsavedDocuments]);
  return (
    <div className="os">
      <TopBar />
      <div className="os-body">
        <main className="desktop" onPointerDown={(e) => e.target === e.currentTarget && setDesktopSel(null)}>
          <DesktopIcons launchers={launchers} />
          {windows.map((w) => (
            <Window key={w.id} w={w} active={w.id === active} />
          ))}
        </main>
      </div>
      <Dock launchers={launchers} />
    </div>
  );
}

/* ------------------------------------------------------------------ */

function TopBar() {
  const profile = useProfile();
  const users = useProfiles();
  const windows = useWindows((s) => s.windows);
  const activeId = activeWindowId(windows);
  const activeApp = appById(windows.find((w) => w.id === activeId)?.appId ?? "");
  const mode = useLessons((s) => s.workspace);
  const lessonId = useLessons((s) => s.lessonId);

  const userMenu = (el: HTMLElement) => {
    const others = users.filter((u) => u.id !== profile.id);
    const items: MenuItem[] = [
      {
        header: (
          <span className="topbar-menu-who">
            <Avatar profile={profile} size={32} />
            <span>
              <strong>{profile.name}</strong>
              <span className="topbar-menu-email">{profile.email}</span>
            </span>
          </span>
        ),
      },
      { divider: true },
      ...(others.length
        ? [
            { header: "Switch user" } as MenuItem,
            ...others.map((u) => ({ label: u.name, hint: u.id, icon: <Avatar profile={u} size={18} />, onClick: () => void os.switchProfile(u.id) })),
          ]
        : []),
      { label: "Create another user…", icon: <Icon.userPlus />, onClick: () => void openCreateUserDialog() },
      { label: "Log out", icon: <Icon.logout />, onClick: () => void os.logout() },
      { divider: true },
      {
        label: "Reset lab…",
        icon: <Icon.reset />,
        danger: true,
        onClick: async () => {
          const ok = await dialog.confirm({
            title: "Reset the whole lab?",
            body: "All users, files, unsaved edits, keys, mail, wallets and lesson progress in this browser are deleted. This cannot be undone.",
            confirmLabel: "Reset everything",
            danger: true,
          });
          if (ok) {
            await resetLab();
            // Reset already confirmed the loss of drafts; don't ask again on reload.
            useWindows.setState({ windows: [] });
            location.reload();
          }
        },
      },
    ];
    openMenu(el, items);
  };

  return (
    <header className="topbar">
      <span className="topbar-brand">
        <Logo size={18} />
        Cyberswaraj Lab
      </span>
      {activeApp && <span className="topbar-app">{activeApp.name}</span>}
      <span className="topbar-spacer" />
      <Clock />
      <ThemeToggle />
      {mode === "free" ? (
        <button className="topbar-btn" onClick={() => {
          useLessons.getState().setWorkspace(lessonId ? "lesson" : "courses");
          os.openApp(LESSONS_APP, { view: lessonId ? "lesson" : "courses" });
        }}>
          <Icon.book /> {lessonId ? "Resume lesson" : "Choose a course"}
        </button>
      ) : (
        <button className="topbar-btn" onClick={() => useLessons.getState().setWorkspace("free")}>
          Free Play
        </button>
      )}
      <button className="topbar-user" onClick={(e) => userMenu(e.currentTarget)} aria-label="User menu">
        <Avatar profile={profile} size={22} />
        <span>{profile.name}</span>
        <Icon.chevronDown />
      </button>
    </header>
  );
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="topbar-clock">
      {now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })}{" "}
      <strong>{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</strong>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Desktop icons: Home, apps, then whatever is in ~/Desktop             */
/* ------------------------------------------------------------------ */

function DesktopIcons({ launchers }: { launchers: AppManifest[] }) {
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    selListeners.add(setSel);
    return () => void selListeners.delete(setSel);
  }, []);
  useFiles();
  const home = os.fs.home();
  const deskDir = `${home}/Desktop`;
  const deskFiles = os.fs.exists(deskDir) ? os.fs.list(deskDir) : [];
  const item = (key: string, icon: ReactNode, label: string, open: () => void, onMenu?: (e: RMouseEvent) => void) => (
    <button
      key={key}
      className={`desktop-icon${sel === key ? " is-selected" : ""}`}
      onClick={() => setSel(key)}
      onDoubleClick={open}
      onKeyDown={(e) => e.key === "Enter" && open()}
      onContextMenu={onMenu}
      title={`${label} (double-click to open)`}
    >
      <span className="desktop-icon-glyph">{icon}</span>
      <span className="desktop-icon-label">{label}</span>
    </button>
  );
  return (
    <div className="desktop-icons">
      {launchers.some((a) => a.id === "files") && item("home", <Icon.home />, "Home", () => os.openApp("files", { path: home }))}
      {launchers.filter((a) => a.id !== "files").map((a) => item(`app:${a.id}`, a.icon, a.name, () => os.openApp(a.id)))}
      {launchers.some((a) => a.id === "files") && deskFiles.map((e) =>
        item(
          e.path,
          e.kind === "dir" ? <Icon.folder /> : fileIcon(e.path, e.data),
          e.name,
          () => os.openFile(e.path),
          (ev) =>
            openMenu(ev, [
              { label: "Open", icon: <Icon.open />, onClick: () => os.openFile(e.path) },
              { label: "Show in Files", icon: <Icon.folder />, onClick: () => os.openApp("files", { path: deskDir, select: e.path }) },
            ]),
        ),
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Dock({ launchers }: { launchers: AppManifest[] }) {
  const windows = useWindows((s) => s.windows);
  const active = activeWindowId(windows);
  const notParked = windows.filter((w) => !w.parked);
  return (
    <nav className="dock" aria-label="Dock">
      <div className="dock-inner">
        {apps
          .filter((a) => launchers.includes(a) || (a.inDock !== false && notParked.some((w) => w.appId === a.id)))
          .map((a) => {
            const open = notParked.filter((w) => w.appId === a.id);
            const top = [...open].sort((x, y) => y.z - x.z)[0];
            const click = () => {
              const wm = useWindows.getState();
              if (!top) os.openApp(a.id);
              else if (top.id === active && !top.minimized) wm.update(top.id, { minimized: true });
              else wm.focus(top.id);
            };
            const menu = (e: RMouseEvent) =>
              openMenu(e, [
                { header: a.name },
                { label: "New window", icon: <Icon.plus />, onClick: () => os.openApp(a.id), disabled: !!a.singleInstance && !!top },
                ...open.map((w) => ({ label: w.title, icon: a.icon, onClick: () => useWindows.getState().focus(w.id) })),
                ...(open.length
                  ? [
                      { divider: true },
                      { label: open.length > 1 ? "Close all" : "Close", icon: <Icon.close />, onClick: () => void useWindows.getState().close(open.map((w) => w.id)) },
                    ]
                  : []),
              ]);
            return (
              <button
                key={a.id}
                className={`dock-item${open.length ? " is-open" : ""}${top && top.id === active ? " is-active" : ""}`}
                onClick={click}
                onContextMenu={menu}
                aria-label={a.name}
              >
                {a.icon}
                <span className="dock-tip">{a.name}</span>
              </button>
            );
          })}
      </div>
    </nav>
  );
}

function Toasts() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span className="toast-icon">{t.kind === "success" ? <Icon.checkCircle /> : t.kind === "error" ? <Icon.xCircle /> : <Icon.info />}</span>
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
