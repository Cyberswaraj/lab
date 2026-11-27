import { useEffect, useRef } from "react";
import { os, useProfile, useToasts } from "../api";
import { resetLab } from "../persist";
import { apps, appById } from "../registry";
import { useWindows, type WindowState } from "../windows";
import { LessonsSidebar } from "./LessonsSidebar";

/*
 * Minimal working shell (desktop, windows, dock, top bar, toasts, lessons sidebar).
 * The core-os workstream owns this folder and replaces the look; keep the behaviour.
 */

export function Shell() {
  const windows = useWindows((s) => s.windows);
  return (
    <div className="os">
      <TopBar />
      <div className="os-body">
        <main className="desktop">
          <DesktopIcons />
          {windows.map((w) => (
            <Window key={w.id} w={w} />
          ))}
          <Toasts />
        </main>
        <LessonsSidebar />
      </div>
      <Dock />
    </div>
  );
}

function TopBar() {
  const profile = useProfile();
  return (
    <header className="topbar">
      <span className="topbar-brand">Cyberswaraj Lab</span>
      <span className="topbar-spacer" />
      <label className="topbar-profile">
        <span className="avatar" style={{ background: profile.colour }}>
          {profile.name[0]}
        </span>
        <select value={profile.id} onChange={(e) => os.switchProfile(e.target.value as typeof profile.id)}>
          {os.profiles().map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <button
        className="topbar-reset"
        onClick={() => {
          if (confirm("Reset the lab? Files, keys, mail and lesson progress in this browser are deleted.")) void resetLab();
        }}
      >
        Reset lab
      </button>
    </header>
  );
}

function DesktopIcons() {
  return (
    <div className="desktop-icons">
      {apps
        .filter((a) => a.inDock !== false)
        .map((a) => (
          <button key={a.id} className="desktop-icon" onDoubleClick={() => os.openApp(a.id)}>
            <span className="desktop-icon-glyph">{a.icon}</span>
            <span>{a.name}</span>
          </button>
        ))}
    </div>
  );
}

function Dock() {
  const windows = useWindows((s) => s.windows);
  return (
    <nav className="dock">
      {apps
        .filter((a) => a.inDock !== false)
        .map((a) => {
          const open = windows.filter((w) => w.appId === a.id);
          return (
            <button
              key={a.id}
              className={`dock-item${open.length ? " is-open" : ""}`}
              title={a.name}
              onClick={() => {
                const top = [...open].sort((x, y) => y.z - x.z)[0];
                if (top) useWindows.getState().focus(top.id);
                else os.openApp(a.id);
              }}
            >
              {a.icon}
            </button>
          );
        })}
    </nav>
  );
}

function Window({ w }: { w: WindowState }) {
  const app = appById(w.appId)!;
  const wm = useWindows.getState;
  const drag = useRef<{ dx: number; dy: number; mode: "move" | "resize" } | null>(null);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if (d.mode === "move") wm().update(w.id, { x: Math.max(0, e.clientX - d.dx), y: Math.max(0, e.clientY - d.dy) });
      else wm().update(w.id, { width: Math.max(320, e.clientX - d.dx), height: Math.max(200, e.clientY - d.dy) });
    };
    const up = () => (drag.current = null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [w.id, wm]);

  if (w.minimized) return null;
  const style = w.maximized
    ? { left: 0, top: 0, width: "100%", height: "100%", zIndex: w.z }
    : { left: w.x, top: w.y, width: w.width, height: w.height, zIndex: w.z };
  const Comp = app.component;
  return (
    <section className="window" style={style} onPointerDown={() => wm().focus(w.id)}>
      <header
        className="window-title"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          drag.current = { dx: e.clientX - w.x, dy: e.clientY - w.y, mode: "move" };
        }}
        onDoubleClick={() => wm().update(w.id, { maximized: !w.maximized })}
      >
        <span className="window-icon">{app.icon}</span>
        <span className="window-name">{w.title}</span>
        <button aria-label="Minimise" onClick={() => wm().update(w.id, { minimized: true })}>
          –
        </button>
        <button aria-label="Maximise" onClick={() => wm().update(w.id, { maximized: !w.maximized })}>
          □
        </button>
        <button aria-label="Close" onClick={() => wm().close(w.id)}>
          ×
        </button>
      </header>
      <div className="window-body">
        <Comp
          windowId={w.id}
          args={w.args}
          setTitle={(title) => wm().update(w.id, { title })}
          close={() => wm().close(w.id)}
        />
      </div>
      {!w.maximized && (
        <div
          className="window-resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            drag.current = { dx: e.clientX - w.width, dy: e.clientY - w.height, mode: "resize" };
          }}
        />
      )}
    </section>
  );
}

function Toasts() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
