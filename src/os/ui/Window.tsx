import { useCallback, useEffect, useRef, type PointerEvent as RPointerEvent } from "react";
import { appById } from "../registry";
import { useWindows, type WindowState } from "../windows";
import { Icon } from "./icons";

/*
 * One app window: drag by the title bar, resize from any edge or corner, minimise (stays mounted, so the app
 * keeps its state), maximise (fills the desktop), close. Coordinates are relative to the desktop area.
 */

const MIN_W = 360;
const MIN_H = 240;
type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const EDGES: Edge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

interface Drag {
  mode: "move" | Edge;
  startX: number;
  startY: number;
  orig: { x: number; y: number; width: number; height: number };
  bounds: { width: number; height: number };
}

export function Window({ w, active }: { w: WindowState; active: boolean }) {
  const app = appById(w.appId);
  const ref = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);
  const wm = useWindows.getState;
  // Stable callbacks: apps call setTitle from effects, so a new function per render would loop.
  const setTitle = useCallback(
    (title: string) => {
      if (wm().windows.find((x) => x.id === w.id)?.title !== title) wm().update(w.id, { title });
    },
    [w.id, wm],
  );
  const close = useCallback(() => wm().close(w.id), [w.id, wm]);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      const { orig: o, bounds: b } = d;
      if (d.mode === "move") {
        wm().update(w.id, {
          x: Math.round(Math.min(b.width - 96, Math.max(96 - o.width, o.x + dx))),
          y: Math.round(Math.min(b.height - 40, Math.max(0, o.y + dy))),
        });
        return;
      }
      let { x, y, width, height } = o;
      if (d.mode.includes("e")) width = Math.max(MIN_W, Math.min(b.width - x, o.width + dx));
      if (d.mode.includes("s")) height = Math.max(MIN_H, Math.min(b.height - y, o.height + dy));
      if (d.mode.includes("w")) {
        const nx = Math.max(0, Math.min(o.x + o.width - MIN_W, o.x + dx));
        width = o.width + (o.x - nx);
        x = nx;
      }
      if (d.mode.includes("n")) {
        const ny = Math.max(0, Math.min(o.y + o.height - MIN_H, o.y + dy));
        height = o.height + (o.y - ny);
        y = ny;
      }
      wm().update(w.id, { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) });
    };
    const up = () => {
      if (!drag.current) return;
      drag.current = null;
      document.body.classList.remove("is-dragging");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [w.id, wm]);

  if (!app) return null;

  const begin = (e: RPointerEvent, mode: Drag["mode"]) => {
    if (e.button !== 0) return;
    const desk = ref.current?.parentElement?.getBoundingClientRect();
    let orig = { x: w.x, y: w.y, width: w.width, height: w.height };
    if (w.maximized) {
      if (mode !== "move") return;
      // Dragging a maximised window restores it under the pointer.
      const relX = desk ? (e.clientX - desk.left) / desk.width : 0.5;
      orig = { ...orig, x: Math.round(e.clientX - (desk?.left ?? 0) - w.width * relX), y: 0 };
      wm().update(w.id, { maximized: false, x: orig.x, y: 0 });
    }
    e.preventDefault();
    document.body.classList.add("is-dragging");
    drag.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      orig,
      bounds: { width: desk?.width ?? window.innerWidth, height: desk?.height ?? window.innerHeight },
    };
  };

  const style = w.maximized ? { zIndex: w.z } : { left: w.x, top: w.y, width: w.width, height: w.height, zIndex: w.z };
  const Comp = app.component;
  const cls = ["window", active && "is-active", w.maximized && "is-maximized", w.minimized && "is-minimized"].filter(Boolean).join(" ");

  return (
    <section
      ref={ref}
      className={cls}
      style={style}
      onPointerDownCapture={() => !active && wm().focus(w.id)}
      aria-label={w.title}
      data-app={w.appId}
    >
      <header className="window-title" onPointerDown={(e) => !(e.target as HTMLElement).closest("button") && begin(e, "move")} onDoubleClick={(e) => !(e.target as HTMLElement).closest("button") && wm().update(w.id, { maximized: !w.maximized })}>
        <span className="window-icon">{app.icon}</span>
        <span className="window-name">{w.title}</span>
        <div className="window-controls">
          <button aria-label="Minimise" title="Minimise" onClick={() => wm().update(w.id, { minimized: true })}>
            <Icon.minimize />
          </button>
          <button aria-label={w.maximized ? "Restore" : "Maximise"} title={w.maximized ? "Restore" : "Maximise"} onClick={() => wm().update(w.id, { maximized: !w.maximized })}>
            {w.maximized ? <Icon.restore /> : <Icon.maximize />}
          </button>
          <button className="window-close" aria-label="Close" title="Close" onClick={() => wm().close(w.id)}>
            <Icon.close />
          </button>
        </div>
      </header>
      <div className="window-body">
        <Comp windowId={w.id} args={w.args} setTitle={setTitle} close={close} />
      </div>
      {!w.maximized && EDGES.map((edge) => <div key={edge} className={`window-edge window-edge-${edge}`} onPointerDown={(e) => begin(e, edge)} />)}
    </section>
  );
}
