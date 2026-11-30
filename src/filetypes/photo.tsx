import { useEffect, useMemo, useState } from "react";
import { ImageViewer } from "../apps/fileopener/viewers";
import { os } from "../os/api";
import { Icon } from "../os/ui/icons";
import { Button, Callout } from "../os/ui/kit";
import type { FileTypeHandler, FileViewerProps } from "../os/types";
import { formatGps, hasMetadata, isJpeg, readMetadata, stripMetadata } from "../privacy/exif";
import "./photo.css";

/* JPEG photos: the picture plus the metadata hidden in the file (EXIF), and a button to save a clean copy. */

function PhotoViewer({ path, data }: FileViewerProps) {
  const meta = useMemo(() => readMetadata(data), [data]);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    os.emit({ type: "custom", name: "photo:inspected", data: { path, segments: meta?.segments ?? 0, gps: !!meta?.gps } });
  }, [path, meta]);

  const saveClean = () => {
    const clean = stripMetadata(data);
    const name = path.split("/").pop()!.replace(/(\.jpe?g)?$/i, "-clean.jpg");
    const target = os.fs.uniqueName(path.slice(0, path.lastIndexOf("/")) || "/", name);
    os.fs.write(target, clean);
    const check = readMetadata(os.fs.read(target));
    os.emit({ type: "custom", name: "photo:stripped", data: { from: path, to: target, clean: !hasMetadata(check) } });
    setSaved(target);
  };

  const rows: [string, string | undefined][] = meta
    ? [
        ["Location", meta.gps ? formatGps(meta.gps) + (meta.gps.altitude ? ` · ${Math.round(meta.gps.altitude)} m up` : "") : undefined],
        ["Taken", meta.taken],
        ["Camera", [meta.make, meta.model].filter(Boolean).join(" ") || undefined],
        ["Owner", meta.artist],
        ["Serial number", meta.serial],
        ["Software", meta.software],
      ]
    : [];
  const shown = rows.filter(([, v]) => v);

  return (
    <div className="photo">
      <ImageViewer path={path} data={data} />
      <section className="photo-meta" aria-label="Photo metadata">
        <h3>Hidden in this file</h3>
        {hasMetadata(meta) ? (
          <>
            {shown.length > 0 ? (
              <dl>
                {shown.map(([k, v]) => (
                  <div key={k} className={k === "Location" ? "is-loud" : undefined}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            ) : <p>This file has metadata blocks, but none this viewer can read.</p>}
            <p className="photo-note">Anyone you send this file to can read all of this. Some apps strip it when you post; plenty don’t.</p>
            <Button variant="primary" onClick={saveClean}>Save a copy without metadata</Button>
            {saved && <Callout tone="ok" title="Saved">{saved.replace(os.fs.home(), "~")}. Open it to check.</Callout>}
          </>
        ) : (
          <Callout tone="ok" title="No metadata">Only the picture is left: no location, time, camera or owner.</Callout>
        )}
      </section>
    </div>
  );
}

const photo: FileTypeHandler = {
  id: "photo",
  label: "JPEG photo",
  priority: 6,
  match: (_path, data) => isJpeg(data),
  viewer: PhotoViewer,
  openWith: ["fileopener"],
  icon: <Icon.fileImage />,
};

export default photo;
