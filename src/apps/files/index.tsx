import { useEffect, useRef, useState, type DragEvent, type MouseEvent as RMouseEvent, type ReactNode } from "react";
import { os, useFiles } from "../../os/api";
import { appById, fileTypeFor, fileTypes } from "../../os/registry";
import type { AppManifest, AppProps, Entry, Path } from "../../os/types";
import { Button, Empty, Icon, IconButton, StatusBar, Toolbar, ToolbarDivider, ToolbarSpacer, dialog, fileIcon, formatBytes, openMenu, type MenuItem } from "../../os/ui/kit";
import { pathUtil } from "../../os/vfs";
import "./files.css";

/* Files: browse your home folder, create/rename/delete, open with an app, import from and save to your real computer. */

const { parentOf, normalize } = pathUtil;
const NAME_RE = /^[^/\\]+$/;
const validName = (dir: Path, current?: string) => (v: string) => {
  const n = v.trim();
  if (!n) return "Type a name.";
  if (!NAME_RE.test(n) || n === "." || n === "..") return "Names can't contain / or be . or ..";
  if (n !== current && os.fs.exists(`${dir === "/" ? "" : dir}/${n}`)) return "Something with that name already exists here.";
  return null;
};
const join = (dir: Path, name: string) => `${dir === "/" ? "" : dir}/${name}`;

function typeLabel(e: Entry) {
  return e.kind === "dir" ? "Folder" : (fileTypeFor(e.path, e.data)?.label ?? "File");
}
function when(ms: number) {
  const d = new Date(ms);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short" });
}

/** Apps that can open a file: from every matching file type, plus Text Editor and File Opener. */
function openWithApps(e: Entry): string[] {
  if (e.kind === "dir") return [];
  const ids = fileTypes.filter((t) => t.match(e.path, e.data)).flatMap((t) => t.openWith ?? []);
  return [...new Set([...ids, "texteditor", "fileopener"])].filter((id) => appById(id));
}

function downloadToComputer(e: Entry) {
  if (e.kind !== "file") return;
  const url = URL.createObjectURL(new Blob([e.data as BlobPart]));
  const a = document.createElement("a");
  a.href = url;
  a.download = e.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Files({ args, setTitle }: AppProps) {
  useFiles();
  const home = os.fs.home();
  const [dir, setDir] = useState<Path>(() => normalize(args.path && os.fs.stat(args.path)?.kind === "dir" ? args.path : home));
  const [back, setBack] = useState<Path[]>([]);
  const [fwd, setFwd] = useState<Path[]>([]);
  const [sel, setSel] = useState<Path | null>((args.select as string) ?? null);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [dropping, setDropping] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);

  const go = (p: Path, record = true) => {
    p = normalize(p);
    if (p === dir) return;
    if (record) {
      setBack((b) => [...b, dir]);
      setFwd([]);
    }
    setDir(p);
    setSel(null);
    os.emit({ type: "custom", name: "files:navigated", data: { path: p } });
  };

  useEffect(() => {
    os.emit({ type: "custom", name: "files:navigated", data: { path: dir } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Opened again (single instance) with new args: navigate there.
  useEffect(() => {
    if (!args.path) return;
    const st = os.fs.stat(args.path);
    if (st?.kind === "dir") go(args.path);
    else if (st) {
      go(parentOf(args.path));
      setSel(args.path);
    }
    if (args.select) setSel(args.select as string);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [args]);

  const exists = os.fs.stat(dir)?.kind === "dir";
  useEffect(() => {
    if (!exists) setDir(home);
  }, [exists, home]);

  const entries = exists ? os.fs.list(dir) : [];
  const selected = entries.find((e) => e.path === sel);
  const dirName = dir === home ? "Home" : dir.split("/").pop() || "/";
  useEffect(() => setTitle(`${dirName} – Files`), [dirName, setTitle]);

  const open = (e: Entry) => (e.kind === "dir" ? go(e.path) : os.openFile(e.path));

  const newFolder = async () => {
    const name = await dialog.prompt({ title: "New folder", label: "Folder name", initial: "New folder", validate: validName(dir), confirmLabel: "Create" });
    if (!name) return;
    os.fs.mkdir(join(dir, name.trim()));
    setSel(join(dir, name.trim()));
  };
  const newText = async () => {
    const name = await dialog.prompt({ title: "New text file", label: "File name", initial: "note.txt", validate: validName(dir), confirmLabel: "Create", selectStem: true });
    if (!name) return;
    const p = join(dir, name.trim());
    os.fs.write(p, "");
    setSel(p);
    os.openFile(p, "texteditor");
  };
  const rename = async (e: Entry) => {
    const name = await dialog.prompt({ title: `Rename ${e.kind === "dir" ? "folder" : "file"}`, label: "New name", initial: e.name, validate: validName(dir, e.name), confirmLabel: "Rename", selectStem: e.kind === "file" });
    if (!name || name.trim() === e.name) return;
    try {
      os.fs.rename(e.path, join(dir, name.trim()));
      setSel(join(dir, name.trim()));
    } catch (err) {
      os.notify((err as Error).message, { kind: "error" });
    }
  };
  const remove = async (e: Entry) => {
    const ok = await dialog.confirm({
      title: `Delete ${e.name}?`,
      body: e.kind === "dir" ? "The folder and everything inside it is deleted. There is no bin." : "The file is deleted for good. There is no bin.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    os.fs.remove(e.path);
    setSel(null);
  };
  const importFiles = async (fileList: FileList | File[]) => {
    const list = Array.from(fileList); // copy: a FileList empties when the input is reset
    let last = "";
    for (const f of list) {
      const p = os.fs.uniqueName(dir, f.name);
      os.fs.write(p, new Uint8Array(await f.arrayBuffer()));
      last = p;
    }
    if (last) {
      setSel(last);
      os.notify(list.length === 1 ? `Imported ${last.split("/").pop()}` : `Imported ${list.length} files`, { kind: "success" });
    }
  };

  const itemMenu = (ev: RMouseEvent, e: Entry) => {
    ev.stopPropagation();
    setSel(e.path);
    const withApps = openWithApps(e);
    const items: MenuItem[] = [
      { label: "Open", icon: <Icon.open />, onClick: () => open(e) },
      ...(withApps.length ? [{ label: "Open with", icon: <Icon.opener />, items: withApps.map((id) => ({ label: appById(id)!.name, icon: appById(id)!.icon, onClick: () => os.openFile(e.path, id) })) }] : []),
      { divider: true },
      { label: "Rename…", icon: <Icon.pencil />, hint: "F2", onClick: () => rename(e) },
      { label: "Copy path", icon: <Icon.copy />, onClick: () => void navigator.clipboard?.writeText(e.path).then(() => os.notify("Path copied")) },
      ...(e.kind === "file" ? [{ label: "Save to my computer", icon: <Icon.download />, onClick: () => downloadToComputer(e) }] : []),
      { divider: true },
      { label: "Delete…", icon: <Icon.trash />, danger: true, hint: "Del", onClick: () => remove(e) },
    ];
    openMenu(ev, items);
  };
  const bgMenu = (ev: RMouseEvent) =>
    openMenu(ev, [
      { label: "New folder…", icon: <Icon.folderPlus />, onClick: newFolder },
      { label: "New text file…", icon: <Icon.filePlus />, onClick: newText },
      { divider: true },
      { label: "Import from my computer…", icon: <Icon.upload />, onClick: () => fileInput.current?.click() },
    ]);

  const onKey = (ev: React.KeyboardEvent) => {
    if ((ev.target as HTMLElement).closest("input")) return;
    const idx = entries.findIndex((e) => e.path === sel);
    if (ev.key === "Enter" && selected) open(selected);
    else if (ev.key === "Delete" && selected) void remove(selected);
    else if (ev.key === "F2" && selected) void rename(selected);
    else if (ev.key === "Backspace" || (ev.altKey && ev.key === "ArrowUp")) dir !== "/" && go(parentOf(dir));
    else if (["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(ev.key) && entries.length) {
      const step = ev.key === "ArrowDown" || ev.key === "ArrowRight" ? 1 : -1;
      setSel(entries[Math.max(0, Math.min(entries.length - 1, idx + step))].path);
    } else return;
    ev.preventDefault();
  };

  const places: { label: string; path: Path; icon: ReactNode }[] = [
    { label: "Home", path: home, icon: <Icon.home /> },
    { label: "Desktop", path: `${home}/Desktop`, icon: <Icon.desktop /> },
    { label: "Documents", path: `${home}/Documents`, icon: <Icon.documents /> },
    { label: "Downloads", path: `${home}/Downloads`, icon: <Icon.download /> },
  ];

  // Breadcrumbs from / to dir; the home part is shown as "Home".
  const crumbs: { label: string; path: Path }[] = [];
  if (dir === home || dir.startsWith(home + "/")) {
    crumbs.push({ label: "Home", path: home });
    let p = home;
    for (const part of dir.slice(home.length).split("/").filter(Boolean)) crumbs.push({ label: part, path: (p = `${p}/${part}`) });
  } else {
    crumbs.push({ label: "/", path: "/" });
    let p = "";
    for (const part of dir.split("/").filter(Boolean)) crumbs.push({ label: part, path: (p = `${p}/${part}`) });
  }

  const drop = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setDropping(true);
    },
    onDragLeave: (e: DragEvent) => e.currentTarget === e.target && setDropping(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setDropping(false);
      if (e.dataTransfer.files.length) void importFiles(e.dataTransfer.files);
    },
  };

  return (
    <div className="files" ref={root} tabIndex={-1} onKeyDown={onKey}>
      <Toolbar>
        <IconButton label="Back" icon={<Icon.back />} disabled={!back.length} onClick={() => { const p = back[back.length - 1]; setBack(back.slice(0, -1)); setFwd([dir, ...fwd]); go(p, false); }} />
        <IconButton label="Forward" icon={<Icon.forward />} disabled={!fwd.length} onClick={() => { const [p, ...rest] = fwd; setFwd(rest); setBack([...back, dir]); go(p, false); }} />
        <IconButton label="Up one folder" icon={<Icon.up />} disabled={dir === "/"} onClick={() => go(parentOf(dir))} />
        <nav className="files-crumbs" aria-label="Location">
          {crumbs.map((c, i) => (
            <span key={c.path} className="files-crumb">
              {i > 0 && <Icon.chevronRight className="files-crumb-sep" />}
              <button className={i === crumbs.length - 1 ? "is-current" : ""} onClick={() => go(c.path)}>
                {c.label}
              </button>
            </span>
          ))}
        </nav>
        <ToolbarSpacer />
        <IconButton label="New folder" icon={<Icon.folderPlus />} onClick={newFolder} />
        <IconButton label="New text file" icon={<Icon.filePlus />} onClick={newText} />
        <IconButton label="Import files from your computer" icon={<Icon.upload />} onClick={() => fileInput.current?.click()} />
        <ToolbarDivider />
        <IconButton label="Icons" icon={<Icon.grid />} active={view === "grid"} onClick={() => setView("grid")} />
        <IconButton label="List" icon={<Icon.list />} active={view === "list"} onClick={() => setView("list")} />
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => { if (e.target.files) void importFiles(Array.from(e.target.files)); e.target.value = ""; }} />
      </Toolbar>
      <div className="files-main">
        <aside className="files-places">
          <span className="files-places-title">Places</span>
          {places.map((p) => (
            <button key={p.path} className={`files-place${dir === p.path ? " is-active" : ""}`} onClick={() => go(p.path)}>
              {p.icon}
              {p.label}
            </button>
          ))}
        </aside>
        <div
          className={`files-pane${dropping ? " is-dropping" : ""}`}
          onPointerDown={(e) => e.target === e.currentTarget && setSel(null)}
          onContextMenu={bgMenu}
          {...drop}
        >
          {entries.length === 0 ? (
            <Empty icon={<Icon.folderOpen />} title="This folder is empty">
              Right-click for a new file or folder, or drag files here from your computer.
            </Empty>
          ) : view === "grid" ? (
            <div className="files-grid" onPointerDown={(e) => e.target === e.currentTarget && setSel(null)}>
              {entries.map((e) => (
                <button
                  key={e.path}
                  className={`files-item${sel === e.path ? " is-selected" : ""}`}
                  onClick={() => setSel(e.path)}
                  onDoubleClick={() => open(e)}
                  onContextMenu={(ev) => itemMenu(ev, e)}
                  title={`${e.name}\n${typeLabel(e)}${e.kind === "file" ? ` · ${formatBytes(e.data.length)}` : ""}`}
                >
                  <span className={`files-item-icon${e.kind === "dir" ? " is-dir" : ""}`}>{e.kind === "dir" ? <Icon.folder /> : fileIcon(e.path, e.data)}</span>
                  <span className="files-item-name">{e.name}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="files-list" role="table">
              <div className="files-row files-row-head" role="row">
                <span>Name</span>
                <span>Type</span>
                <span>Size</span>
                <span>Modified</span>
              </div>
              {entries.map((e) => (
                <button
                  key={e.path}
                  role="row"
                  className={`files-row${sel === e.path ? " is-selected" : ""}`}
                  onClick={() => setSel(e.path)}
                  onDoubleClick={() => open(e)}
                  onContextMenu={(ev) => itemMenu(ev, e)}
                >
                  <span className="files-row-name">
                    <span className={`files-row-icon${e.kind === "dir" ? " is-dir" : ""}`}>{e.kind === "dir" ? <Icon.folder /> : fileIcon(e.path, e.data)}</span>
                    {e.name}
                  </span>
                  <span>{typeLabel(e)}</span>
                  <span className="files-mono">{e.kind === "file" ? formatBytes(e.data.length) : "—"}</span>
                  <span>{when(e.mtime)}</span>
                </button>
              ))}
            </div>
          )}
          {dropping && <div className="files-drop">Drop to copy into {dirName}</div>}
        </div>
      </div>
      <StatusBar>
        {selected ? (
          <>
            <span className="files-mono files-status-path">{selected.path}</span>
            <span>
              {typeLabel(selected)}
              {selected.kind === "file" && ` · ${formatBytes(selected.data.length)}`}
            </span>
            <ToolbarSpacer />
            <Button size="sm" variant="ghost" onClick={() => open(selected)}>
              Open
            </Button>
            {selected.kind === "file" && (
              <Button size="sm" variant="ghost" trailing={<Icon.chevronDown />} onClick={(ev) => itemMenu(ev, selected)}>
                More
              </Button>
            )}
          </>
        ) : (
          <>
            <span>
              {entries.length} item{entries.length === 1 ? "" : "s"}
            </span>
            <ToolbarSpacer />
            <span className="files-mono files-status-path">{dir}</span>
          </>
        )}
      </StatusBar>
    </div>
  );
}

const manifest: AppManifest = {
  id: "files",
  name: "Files",
  icon: <Icon.folder />,
  component: Files,
  defaultSize: { width: 820, height: 520 },
  order: 10,
};

export default manifest;
