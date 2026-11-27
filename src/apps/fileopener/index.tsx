import { useEffect, useMemo, useState } from "react";
import { os, useFiles } from "../../os/api";
import { appById, fileTypes } from "../../os/registry";
import { Button, Empty, Icon, StatusBar, Tabs, Toolbar, ToolbarSpacer, dialog, formatBytes, openMenu } from "../../os/ui/kit";
import type { AppManifest, AppProps, FileTypeHandler } from "../../os/types";
import "./fileopener.css";

/*
 * File Opener: shows any file with the viewers of every file type that matches it (most specific first), plus the
 * generic Text and Hex views. "Open with" lists the apps those file types offer.
 */

function FileOpener({ args, setTitle }: AppProps) {
  const [path, setPath] = useState<string | undefined>(args.path);
  useEffect(() => setPath(args.path), [args.path]);
  const files = useFiles();
  const entry = path ? files[path] : undefined;
  const data = entry?.kind === "file" ? entry.data : undefined;

  const handlers = useMemo<FileTypeHandler[]>(
    () => (path && data ? fileTypes.filter((t) => t.match(path, data)) : []),
    [path, data],
  );
  const views = handlers.filter((h) => h.viewer);
  // Always offer Text and Hex: comparing them is half the point.
  for (const id of ["text", "binary"]) {
    const h = fileTypes.find((t) => t.id === id);
    if (h && !views.includes(h)) views.push(h);
  }
  const [view, setView] = useState<string>("");
  useEffect(() => setView(""), [path]);
  const current = views.find((v) => v.id === view) ?? views[0];

  const name = path?.split("/").pop() ?? "";
  useEffect(() => setTitle(name ? `${name} – File Opener` : "File Opener"), [name, setTitle]);

  const pick = async () => {
    const p = await dialog.pickFile({ title: "Open a file", mode: "open", dir: path ? path.slice(0, path.lastIndexOf("/")) || "/" : undefined });
    if (p) {
      setPath(p);
      os.emit({ type: "file:opened", path: p, app: "fileopener" });
    }
  };

  if (!path || !data)
    return (
      <div className="fileopener">
        <Empty
          icon={<Icon.opener />}
          title={path ? "File not found" : "Open any file"}
          action={
            <Button variant="primary" icon={<Icon.open />} onClick={pick}>
              Choose a file…
            </Button>
          }
        >
          {path ? `${path} doesn't exist any more.` : "See what's inside: as text, as raw bytes, or with a special viewer."}
        </Empty>
      </div>
    );

  const apps = [...new Set(handlers.flatMap((h) => h.openWith ?? []))].filter((id) => id !== "fileopener" && appById(id));
  const label = handlers[0]?.label ?? "File";
  const Viewer = current?.viewer;

  return (
    <div className="fileopener">
      <Toolbar>
        <span className="fileopener-icon">{handlers[0]?.icon ?? <Icon.file />}</span>
        <div className="fileopener-head">
          <strong>{name}</strong>
          <span>
            {label} · {formatBytes(data.length)}
          </span>
        </div>
        <ToolbarSpacer />
        <Button size="sm" icon={<Icon.open />} onClick={pick}>
          Open…
        </Button>
        {apps.length > 0 && (
          <Button
            size="sm"
            trailing={<Icon.chevronDown />}
            onClick={(e) =>
              openMenu(
                e.currentTarget,
                apps.map((id) => ({ label: appById(id)!.name, icon: appById(id)!.icon, onClick: () => os.openFile(path, id) })),
              )
            }
          >
            Open with
          </Button>
        )}
      </Toolbar>
      {views.length > 1 && (
        <div className="fileopener-tabs">
          <span className="fileopener-tabs-label">View as</span>
          <Tabs
            value={current?.id ?? ""}
            onChange={setView}
            tabs={views.map((v) => ({ id: v.id, label: v.id === "binary" ? "Hex (raw bytes)" : v.id === "text" ? "Text" : v.label }))}
          />
        </div>
      )}
      <div className="fileopener-body">{Viewer && <Viewer key={`${path}:${current.id}`} path={path} data={data} />}</div>
      <StatusBar>
        <span className="fileopener-path">{path}</span>
        <ToolbarSpacer />
        <span>{data.length.toLocaleString()} bytes</span>
      </StatusBar>
    </div>
  );
}

const manifest: AppManifest = {
  id: "fileopener",
  name: "File Opener",
  icon: <Icon.opener />,
  component: FileOpener,
  defaultSize: { width: 780, height: 540 },
  order: 45,
};

export default manifest;
