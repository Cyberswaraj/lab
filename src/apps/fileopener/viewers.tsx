import { useEffect, useMemo, useState } from "react";
import { decodeLossy, hexRows, imageMime, looksLikeText } from "../../filetypes/detect";
import { Button, Callout } from "../../os/ui/kit";
import type { FileViewerProps } from "../../os/types";

/* Generic viewers used by File Opener (and registered by src/filetypes/generic.tsx). */

const PAGE = 4096; // bytes per "show more" step in the hex view

export function TextViewer({ data }: FileViewerProps) {
  const text = useMemo(() => decodeLossy(data), [data]);
  const binary = !looksLikeText(data);
  return (
    <div className="fileopener-text">
      {binary && (
        <Callout tone="warn" title="This is not text">
          These bytes don't spell out letters, so a text view shows gibberish. Try the Hex view to see the real bytes.
        </Callout>
      )}
      <pre className={`fileopener-pre${binary ? " is-binary" : ""}`}>{text || <span className="fileopener-faint">(empty file)</span>}</pre>
    </div>
  );
}

export function HexViewer({ data }: FileViewerProps) {
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [data]);
  const rows = useMemo(() => hexRows(data, 0, limit), [data, limit]);
  return (
    <div className="fileopener-hex">
      <p className="fileopener-hexhelp">
        Every file is just bytes. Each pair like <code>4f</code> is one byte (0 to 255) written in hexadecimal. The right
        column shows the bytes that happen to be printable letters.
      </p>
      <div className="fileopener-hexgrid" role="table">
        {rows.map((r) => (
          <div key={r.offset} className="fileopener-hexrow" role="row">
            <span className="fileopener-hexoff">{r.offset}</span>
            <span className="fileopener-hexbytes">
              {r.hex.slice(0, 8).join(" ")}
              {r.hex.length > 8 ? "  " + r.hex.slice(8).join(" ") : ""}
            </span>
            <span className="fileopener-hexascii">{r.ascii}</span>
          </div>
        ))}
        {data.length === 0 && <span className="fileopener-faint">(empty file: 0 bytes)</span>}
      </div>
      {limit < data.length && (
        <div className="fileopener-more">
          <span>
            Showing {limit.toLocaleString()} of {data.length.toLocaleString()} bytes
          </span>
          <Button size="sm" onClick={() => setLimit((l) => l + PAGE * 4)}>
            Show more
          </Button>
        </div>
      )}
    </div>
  );
}

export function ImageViewer({ path, data }: FileViewerProps) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    // Created in the effect so its cleanup (also run by StrictMode's remount) never revokes a URL still in use.
    const mime = imageMime(path, data) ?? "application/octet-stream";
    const next = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [path, data]);
  return (
    <div className="fileopener-image">
      {url && <img src={url} alt={path.split("/").pop()} />}
    </div>
  );
}
