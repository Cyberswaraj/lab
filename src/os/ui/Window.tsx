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
  const setUnsavedDocument = useCallback(
    (unsavedDocument?: string) => wm().update(w.id, { unsavedDocument }),
    [w.id, wm],
  );
  const close = useCallback(() => void wm().close([w.id]), [w.id, wm]);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      const { orig: o, bounds: b } = d;
      if (d.mode === "move") {
        wm().update(w.id, {
          x: Math.round(Math.max(0, Math.min(b.width - o.width, o.x + dx))),
          y: Math.round(Math.max(0, Math.min(b.height - o.height, o.y + dy))),
        });
        return;
      }
      let { x, y, width, height } = o;
      const minW = Math.min(MIN_W, b.width);
      const minH = Math.min(MIN_H, b.height);
      if (d.mode.includes("e")) width = Math.max(minW, Math.min(b.width - x, o.width + dx));
      if (d.mode.includes("s")) height = Math.max(minH, Math.min(b.height - y, o.height + dy));
      if (d.mode.includes("w")) {
        const nx = Math.max(0, Math.min(o.x + o.width - minW, o.x + dx));
        width = o.width + (o.x - nx);
        x = nx;
      }
      if (d.mode.includes("n")) {
        const ny = Math.max(0, Math.min(o.y + o.height - minH, o.y + dy));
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
      up();
    };
  }, [w.id, wm]);

  if (!app) return null;

  const begin = (e: RPointerEvent, mode: Drag["mode"]) => {
    if (e.button !== 0) return;
    const el = ref.current;
    const desk = el?.parentElement?.getBoundingClientRect();
    if (!el || !desk) return;
    let orig = { x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
    if (w.maximized) {
      if (mode !== "move") return;
      // Dragging a maximised window restores it under the pointer.
      const width = Math.min(w.width, desk.width);
      const height = Math.min(w.height, desk.height);
      const relX = (e.clientX - desk.left) / desk.width;
      orig = { x: Math.round((desk.width - width) * relX), y: 0, width, height };
      wm().update(w.id, { maximized: false, x: orig.x, y: 0 });
    }
    e.preventDefault();
    document.body.classList.add("is-dragging");
    drag.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      orig,
      bounds: { width: desk.width, height: desk.height },
    };
  };

  // Fit the live desktop without discarding the saved geometry when the viewport shrinks.
  const style = w.maximized ? { zIndex: w.z } : {
    left: `clamp(0px, ${w.x}px, calc(100% - ${w.width}px))`,
    top: `clamp(0px, ${w.y}px, calc(100% - ${w.height}px))`,
    width: `min(${w.width}px, 100%)`,
    height: `min(${w.height}px, 100%)`,
    zIndex: w.z,
  };
  const Comp = app.component;
  const cls = ["window", active && "is-active", w.maximized && "is-maximized", w.minimized && "is-minimized", w.parked && "is-parked"].filter(Boolean).join(" ");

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
          <button className="window-close" aria-label="Close" title="Close" onClick={close}>
            <Icon.close />
          </button>
        </div>
      </header>
      <div className="window-body">
        <Comp windowId={w.id} args={w.args} setTitle={setTitle} setUnsavedDocument={setUnsavedDocument} close={close} />
      </div>
      {!w.maximized && EDGES.map((edge) => <div key={edge} className={`window-edge window-edge-${edge}`} onPointerDown={(e) => begin(e, edge)} />)}
    </section>
  );
}
