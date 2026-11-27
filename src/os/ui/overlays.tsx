import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { useFiles } from "../api";
import { fileTypeFor } from "../registry";
import type { Path } from "../types";
import { pathUtil, vfs } from "../vfs";
import { Icon } from "./icons";

/*
 * Menus and modal dialogs, rendered once by the Shell (<OverlayLayer />) and opened imperatively from anywhere:
 *
 *   openMenu(e, [{ label: "Rename", icon: <Icon.pencil/>, onClick }])       context / dropdown menu
 *   await dialog.confirm({ title, body, confirmLabel, danger })            -> boolean
 *   await dialog.prompt({ title, label, initial, validate })               -> string | null
 *   await dialog.pickFile({ title, mode: "open" | "save", dir, name })     -> Path | null
 *   await dialog.alert({ title, body })
 *   await dialog.custom((done) => <MyDialogBody onClose={done} />)          -> whatever done() got
 */

/* ------------------------------------------------------------------ */
/* Menus                                                               */
/* ------------------------------------------------------------------ */

export interface MenuItem {
  label?: ReactNode;
  icon?: ReactNode;
  hint?: ReactNode; // right-aligned, e.g. a shortcut
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  items?: MenuItem[]; // submenu
  header?: ReactNode; // non-clickable label row
}

interface MenuState {
  menu: { x: number; y: number; items: MenuItem[]; minWidth?: number } | null;
}
const useMenu = create<MenuState>()(() => ({ menu: null }));

/** Open a menu at the pointer (MouseEvent) or under an element (anchor rect). */
export function openMenu(
  at: { clientX: number; clientY: number; preventDefault?: () => void } | DOMRect | HTMLElement,
  items: MenuItem[],
) {
  let x: number, y: number, minWidth: number | undefined;
  if (at instanceof HTMLElement) at = at.getBoundingClientRect();
  if (at instanceof DOMRect) {
    x = at.left;
    y = at.bottom + 4;
    minWidth = at.width;
  } else {
    at.preventDefault?.();
    x = at.clientX;
    y = at.clientY;
  }
  useMenu.setState({ menu: { x, y, items, minWidth } });
}
export const closeMenu = () => useMenu.setState({ menu: null });

function MenuList({ items, x, y, minWidth, onDone }: { items: MenuItem[]; x: number; y: number; minWidth?: number; onDone(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [sub, setSub] = useState<{ idx: number; x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.max(4, Math.min(x, window.innerWidth - r.width - 8)),
      y: Math.max(4, y + r.height > window.innerHeight - 8 ? y - r.height : y),
    });
  }, [x, y]);
  return (
    <>
      <div ref={ref} className="kit-menu" role="menu" style={{ left: pos.x, top: pos.y, minWidth }}>
        {items.map((it, i) =>
          it.divider ? (
            <div key={i} className="kit-menu-divider" />
          ) : it.header ? (
            <div key={i} className="kit-menu-header">
              {it.header}
            </div>
          ) : (
            <button
              key={i}
              role="menuitem"
              className={`kit-menu-item${it.danger ? " is-danger" : ""}${sub?.idx === i ? " is-active" : ""}`}
              disabled={it.disabled}
              onMouseEnter={(e) => {
                if (it.items) {
                  const r = e.currentTarget.getBoundingClientRect();
                  setSub({ idx: i, x: r.right + 2, y: r.top - 5 });
                } else setSub(null);
              }}
              onClick={() => {
                if (it.items) return;
                onDone();
                it.onClick?.();
              }}
            >
              <span className="kit-menu-icon">{it.icon}</span>
              <span className="kit-menu-label">{it.label}</span>
              {it.items ? <Icon.chevronRight className="kit-menu-sub" /> : it.hint ? <span className="kit-menu-hint">{it.hint}</span> : null}
            </button>
          ),
        )}
      </div>
      {sub && items[sub.idx]?.items && <MenuList items={items[sub.idx].items!} x={sub.x} y={sub.y} onDone={onDone} />}
    </>
  );
}

function MenuLayer() {
  const menu = useMenu((s) => s.menu);
  useEffect(() => {
    if (!menu) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && closeMenu();
    window.addEventListener("keydown", key);
    window.addEventListener("blur", closeMenu);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", closeMenu);
    };
  }, [menu]);
  if (!menu) return null;
  return (
    <div
      className="kit-menu-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && closeMenu()}
      onContextMenu={(e) => {
        e.preventDefault();
        closeMenu();
      }}
    >
      <MenuList items={menu.items} x={menu.x} y={menu.y} minWidth={menu.minWidth} onDone={closeMenu} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dialogs                                                             */
/* ------------------------------------------------------------------ */

type Render = (done: (value: unknown) => void) => ReactNode;
interface DialogEntry {
  id: number;
  render: Render;
  resolve(value: unknown): void;
  dismissValue: unknown;
}
const useDialogs = create<{ stack: DialogEntry[] }>()(() => ({ stack: [] }));
let dialogSeq = 0;

function push<T>(render: (done: (v: T) => void) => ReactNode, dismissValue: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const id = ++dialogSeq;
    const finish = (v: unknown) => {
      useDialogs.setState((s) => ({ stack: s.stack.filter((d) => d.id !== id) }));
      resolve(v as T);
    };
    useDialogs.setState((s) => ({
      stack: [...s.stack, { id, render: render as Render, resolve: finish, dismissValue }],
    }));
  });
}

/** Frame for a dialog: title, body, footer. Use inside dialog.custom too. */
export function DialogFrame({
  title,
  icon,
  children,
  footer,
  width,
  tone,
}: {
  title: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
  tone?: "danger";
}) {
  return (
    <div className={`kit-dialog${tone === "danger" ? " is-danger" : ""}`} style={{ width }} role="dialog" aria-modal="true">
      <header className="kit-dialog-head">
        {icon && <span className="kit-dialog-icon">{icon}</span>}
        <h2>{title}</h2>
      </header>
      {children && <div className="kit-dialog-body">{children}</div>}
      {footer && <footer className="kit-dialog-foot">{footer}</footer>}
    </div>
  );
}

function ConfirmDialog(p: {
  title: ReactNode;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string | null;
  danger?: boolean;
  done(v: boolean): void;
}) {
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => ok.current?.focus(), []);
  return (
    <DialogFrame
      title={p.title}
      tone={p.danger ? "danger" : undefined}
      icon={p.danger ? <Icon.alert /> : <Icon.info />}
      footer={
        <>
          {p.cancelLabel !== null && (
            <button className="kit-btn kit-btn-secondary" onClick={() => p.done(false)}>
              {p.cancelLabel ?? "Cancel"}
            </button>
          )}
          <button ref={ok} className={`kit-btn ${p.danger ? "kit-btn-danger" : "kit-btn-primary"}`} onClick={() => p.done(true)}>
            {p.confirmLabel ?? "OK"}
          </button>
        </>
      }
    >
      {p.body}
    </DialogFrame>
  );
}

function PromptDialog(p: {
  title: ReactNode;
  label?: ReactNode;
  body?: ReactNode;
  initial?: string;
  placeholder?: string;
  confirmLabel?: string;
  secret?: boolean;
  validate?: (v: string) => string | null;
  selectStem?: boolean;
  done(v: string | null): void;
}) {
  const [value, setValue] = useState(p.initial ?? "");
  const [touched, setTouched] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.focus();
    const dot = (p.initial ?? "").lastIndexOf(".");
    if (p.selectStem && dot > 0) el.setSelectionRange(0, dot);
    else el.select();
  }, [p.initial, p.selectStem]);
  const error = p.validate?.(value) ?? null;
  const submit = () => {
    setTouched(true);
    if (!error) p.done(value);
  };
  return (
    <DialogFrame
      title={p.title}
      footer={
        <>
          <button className="kit-btn kit-btn-secondary" onClick={() => p.done(null)}>
            Cancel
          </button>
          <button className="kit-btn kit-btn-primary" onClick={submit} disabled={touched && !!error}>
            {p.confirmLabel ?? "OK"}
          </button>
        </>
      }
    >
      {p.body}
      <label className="kit-field">
        {p.label && <span className="kit-field-label">{p.label}</span>}
        <input
          ref={input}
          className={`kit-input${touched && error ? " is-invalid" : ""}`}
          type={p.secret ? "password" : "text"}
          value={value}
          placeholder={p.placeholder}
          spellCheck={false}
          onChange={(e) => {
            setValue(e.target.value);
            setTouched(true);
          }}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        {touched && error && <span className="kit-field-error">{error}</span>}
      </label>
    </DialogFrame>
  );
}

function FilePickerDialog(p: {
  title?: ReactNode;
  mode: "open" | "save" | "folder";
  dir?: Path;
  name?: string;
  confirmLabel?: string;
  done(v: Path | null): void;
}) {
  useFiles();
  const home = vfs.home();
  const start = p.dir && vfs.stat(p.dir)?.kind === "dir" ? p.dir : home;
  const [dir, setDir] = useState(start);
  const [selected, setSelected] = useState<Path | null>(null);
  const [name, setName] = useState(p.name ?? "");
  const entries = vfs.list(dir);
  const places = [
    { label: "Home", path: home, icon: <Icon.home /> },
    { label: "Desktop", path: `${home}/Desktop`, icon: <Icon.desktop /> },
    { label: "Documents", path: `${home}/Documents`, icon: <Icon.documents /> },
    { label: "Downloads", path: `${home}/Downloads`, icon: <Icon.download /> },
  ];
  const crumbs = useMemo(() => {
    const rel = dir.startsWith(home) ? dir.slice(home.length) : dir;
    const parts = rel.split("/").filter(Boolean);
    const out = [{ label: dir.startsWith(home) ? "Home" : "/", path: dir.startsWith(home) ? home : "/" }];
    let acc = out[0].path;
    for (const part of parts) {
      acc = acc === "/" ? `/${part}` : `${acc}/${part}`;
      out.push({ label: part, path: acc });
    }
    return out;
  }, [dir, home]);

  const target: Path | null =
    p.mode === "save" ? (name.trim() ? `${dir}/${name.trim()}` : null) : p.mode === "folder" ? selected ?? dir : selected;
  const submit = async () => {
    if (!target) return;
    if (p.mode === "save" && vfs.stat(target)?.kind === "dir") return setDir(target);
    if (p.mode === "save" && name.includes("/")) return;
    if (p.mode === "save" && vfs.exists(target)) {
      const ok = await dialog.confirm({
        title: `Replace "${pathUtil.baseName(target)}"?`,
        body: "A file with this name already exists in this folder. Saving replaces it.",
        confirmLabel: "Replace",
        danger: true,
      });
      if (!ok) return;
    }
    p.done(target);
  };
  return (
    <DialogFrame
      title={p.title ?? (p.mode === "save" ? "Save as" : p.mode === "folder" ? "Choose a folder" : "Open a file")}
      width={720}
      footer={
        <>
          {p.mode === "save" && (
            <label className="kit-picker-name">
              <span>Name</span>
              <input
                className="kit-input"
                autoFocus
                value={name}
                spellCheck={false}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void submit()}
              />
            </label>
          )}
          <span className="kit-grow" />
          <button className="kit-btn kit-btn-secondary" onClick={() => p.done(null)}>
            Cancel
          </button>
          <button className="kit-btn kit-btn-primary" disabled={!target} onClick={() => void submit()}>
            {p.confirmLabel ?? (p.mode === "save" ? "Save" : p.mode === "folder" ? "Choose" : "Open")}
          </button>
        </>
      }
    >
      <div className="kit-picker">
        <nav className="kit-picker-places">
          {places.map((pl) => (
            <button
              key={pl.path}
              className={`kit-picker-place${dir === pl.path ? " is-active" : ""}`}
              onClick={() => {
                setDir(pl.path);
                setSelected(null);
              }}
            >
              {pl.icon}
              {pl.label}
            </button>
          ))}
        </nav>
        <div className="kit-picker-main">
          <div className="kit-picker-crumbs">
            {crumbs.map((c, i) => (
              <span key={c.path}>
                {i > 0 && <Icon.chevronRight />}
                <button onClick={() => setDir(c.path)}>{c.label}</button>
              </span>
            ))}
          </div>
          <div className="kit-picker-list">
            {entries.length === 0 && <p className="kit-picker-empty">This folder is empty.</p>}
            {entries.map((e) => {
              const dimmed = p.mode === "folder" && e.kind === "file";
              return (
                <button
                  key={e.path}
                  className={`kit-picker-row${selected === e.path ? " is-selected" : ""}${dimmed ? " is-dimmed" : ""}`}
                  onClick={() => {
                    if (dimmed) return;
                    setSelected(e.path);
                    if (e.kind === "file" && p.mode === "save") setName(e.name);
                  }}
                  onDoubleClick={() => {
                    if (e.kind === "dir") {
                      setDir(e.path);
                      setSelected(null);
                    } else if (p.mode === "open") p.done(e.path);
                    else if (p.mode === "save") void submit();
                  }}
                >
                  <span className="kit-picker-icon">{e.kind === "dir" ? <Icon.folder /> : fileIcon(e.path, e.data)}</span>
                  <span className="kit-picker-label">{e.name}</span>
                  <span className="kit-picker-meta">{e.kind === "dir" ? "Folder" : formatBytes(e.data.length)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </DialogFrame>
  );
}

export const dialog = {
  confirm: (o: { title: ReactNode; body?: ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean }) =>
    push<boolean>((done) => <ConfirmDialog {...o} done={done} />, false),
  alert: (o: { title: ReactNode; body?: ReactNode; confirmLabel?: string }) =>
    push<boolean>((done) => <ConfirmDialog {...o} cancelLabel={null} done={done} />, true).then(() => undefined),
  prompt: (o: {
    title: ReactNode;
    label?: ReactNode;
    body?: ReactNode;
    initial?: string;
    placeholder?: string;
    confirmLabel?: string;
    secret?: boolean;
    /** Return an error message or null. */
    validate?: (v: string) => string | null;
    /** Preselect the name without the extension (for renames). */
    selectStem?: boolean;
  }) => push<string | null>((done) => <PromptDialog {...o} done={done} />, null),
  pickFile: (o: { title?: ReactNode; mode?: "open" | "save" | "folder"; dir?: Path; name?: string; confirmLabel?: string } = {}) =>
    push<Path | null>((done) => <FilePickerDialog mode="open" {...o} done={done} />, null),
  custom: <T,>(render: (done: (v: T) => void) => ReactNode, dismissValue: T) => push<T>(render, dismissValue),
};

function DialogLayer() {
  const stack = useDialogs((s) => s.stack);
  const top = stack[stack.length - 1];
  useEffect(() => {
    if (!top) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        top.resolve(top.dismissValue);
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [top]);
  return (
    <>
      {stack.map((d) => (
        <div key={d.id} className="kit-dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && d.resolve(d.dismissValue)}>
          {d.render(d.resolve)}
        </div>
      ))}
    </>
  );
}

export function OverlayLayer() {
  return (
    <>
      <DialogLayer />
      <MenuLayer />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Small shared helpers                                                */
/* ------------------------------------------------------------------ */

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Icon for a file: its file type's icon, else a generic document. */
export function fileIcon(path: Path, data: Uint8Array): ReactNode {
  return fileTypeFor(path, data)?.icon ?? <Icon.file />;
}
