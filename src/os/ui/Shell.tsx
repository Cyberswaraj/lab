import { useEffect, useState, type MouseEvent as RMouseEvent, type ReactNode } from "react";
import { os, useFiles, useProfile, useProfiles, useToasts } from "../api";
import { useHydrated } from "../boot";
import { useLessons } from "../lessons";
import { resetLab } from "../persist";
import { apps, appById } from "../registry";
import { useSystem } from "../store";
import { activeWindowId, useWindows } from "../windows";
import { LessonsSidebar } from "./LessonsSidebar";
import { Avatar, Icon, dialog, fileIcon, openMenu, type MenuItem } from "./kit";
import { LoginScreen, Logo, openCreateUserDialog } from "./Login";
import { OverlayLayer } from "./overlays";
import { ThemeToggle } from "./ThemeToggle";
import { Window } from "./Window";
import "../../styles/kit.css";
import "../../styles/login.css";

/* The shell: top bar, desktop (icons + windows), dock, lessons sidebar, toasts. Login screen until someone logs in. */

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
  const windows = useWindows((s) => s.windows);
  const active = activeWindowId(windows);
  const hasUnsavedDocuments = windows.some((w) => !!w.unsavedDocument);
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
          <DesktopIcons />
          {windows.map((w) => (
            <Window key={w.id} w={w} active={w.id === active} />
          ))}
        </main>
        <LessonsSidebar />
      </div>
      <Dock />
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
  const lessonsOpen = useLessons((s) => s.open);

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
      <button
        className={`topbar-btn${lessonsOpen ? " is-active" : ""}`}
        onClick={() => useLessons.getState().setOpen(!lessonsOpen)}
        title={lessonsOpen ? "Hide lessons" : "Show lessons"}
      >
        <Icon.book /> Lessons
      </button>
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

function DesktopIcons() {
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
      {item("home", <Icon.home />, "Home", () => os.openApp("files", { path: home }))}
      {apps.filter((a) => a.inDock !== false && a.id !== "files").map((a) => item(`app:${a.id}`, a.icon, a.name, () => os.openApp(a.id)))}
      {deskFiles.map((e) =>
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

function Dock() {
  const windows = useWindows((s) => s.windows);
  const active = activeWindowId(windows);
  return (
    <nav className="dock" aria-label="Dock">
      <div className="dock-inner">
        {apps
          .filter((a) => a.inDock !== false)
          .map((a) => {
            const open = windows.filter((w) => w.appId === a.id);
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
