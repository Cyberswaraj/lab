import { useEffect, useMemo, type ReactNode } from "react";
import { formatBytes, isBytes, isDict, isTorrentBytes, parseTorrent, pieceRange, type BValue, type TorrentMeta } from "../../crypto/torrent";
import { os } from "../../os/api";
import type { FileTypeHandler, FileViewerProps } from "../../os/types";
import { Button, Callout, Card, Hash } from "../../os/ui/kit";
import { TorrentIcon } from "./icon";
import "./torrents.css";

/*
 * .torrent files: File Opener shows what is inside (the decoded bencode, the files, the piece length, every
 * piece's SHA-1 and the info hash). Double-click opens them in Torrents.
 */

const dec = new TextDecoder("utf-8", { fatal: true });

function asText(b: Uint8Array): string | null {
  try {
    const s = dec.decode(b);
    return /^[\x20-\x7e\u00a0-\uffff\n\t]*$/.test(s) ? s : null;
  } catch {
    return null;
  }
}

/** Pretty-printed bencode, like a JSON viewer. The `pieces` blob is summarised, the info dict highlighted. */
function renderValue(v: BValue, indent: string, key?: string): ReactNode {
  if (typeof v === "number") return <span className="n">{v}</span>;
  if (isBytes(v)) {
    if (key === "pieces") return <span className="b">{`<${v.length} bytes: ${v.length / 20} SHA-1 hashes of 20 bytes, listed below>`}</span>;
    const t = asText(v);
    if (t === null) return <span className="b">{`<${v.length} bytes of binary>`}</span>;
    return <span className="s">{JSON.stringify(t.length > 120 ? t.slice(0, 120) + "…" : t)}</span>;
  }
  const inner = indent + "  ";
  if (Array.isArray(v)) {
    if (v.length === 0) return "[]";
    return (
      <>
        {"[\n"}
        {v.map((x, i) => (
          <span key={i}>
            {inner}
            {renderValue(x, inner)}
            {i < v.length - 1 ? ",\n" : "\n"}
          </span>
        ))}
        {indent + "]"}
      </>
    );
  }
  if (isDict(v)) {
    const keys = Object.keys(v);
    return (
      <>
        {"{\n"}
        {keys.map((k, i) => (
          <span key={k} className={k === "info" && indent === "" ? "info" : undefined}>
            {inner}
            <span className="k">{JSON.stringify(k)}</span>: {renderValue(v[k], inner, k)}
            {i < keys.length - 1 ? ",\n" : "\n"}
          </span>
        ))}
        {indent + "}"}
      </>
    );
  }
  return String(v);
}

function TorrentViewer({ path, data }: FileViewerProps) {
  const parsed = useMemo((): { meta: TorrentMeta } | { error: string } => {
    try {
      return { meta: parseTorrent(data) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [data]);
  const meta = "meta" in parsed ? parsed.meta : undefined;

  // Depend on strings only: the host may hand us a fresh `data` array on every render.
  const infoHash = meta?.infoHash;
  useEffect(() => {
    if (infoHash) os.emit({ type: "custom", name: "torrent:inspected", data: { infoHash, path } });
  }, [infoHash, path]);

  if (!meta) {
    return (
      <div className="torrentview torrentview-error">
        <Callout tone="bad" title="This .torrent file is broken">
          It could not be decoded as bencode: {"error" in parsed ? parsed.error : ""}
        </Callout>
      </div>
    );
  }

  return (
    <div className="torrentview">
      <div>
        <h2>{meta.name}</h2>
        <p style={{ margin: "6px 0 0", color: "var(--text-muted)", fontSize: 13 }}>
          A .torrent file doesn’t contain the files. It contains their names and sizes, and a SHA-1 fingerprint of every
          piece, so you can check each piece you get from a stranger.
        </p>
      </div>
      <div className="torrentview-actions">
        <Button variant="primary" icon={<TorrentIcon />} onClick={() => os.openFile(path, "torrents")}>
          Open in Torrents
        </Button>
      </div>

      <Card title="Info hash: the torrent’s identity">
        <Hash value={meta.infoHash} />
        <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
          SHA-1 of the bencoded <code>info</code> part ({meta.infoBytes.length.toLocaleString()} bytes, highlighted in the tree below).
          Change one letter of a file name or one piece hash and this changes completely. A magnet link carries only this.
        </p>
      </Card>

      <Card title="Details">
        <dl className="torrentview-facts">
          <dt>Name</dt>
          <dd>{meta.name}</dd>
          <dt>Total size</dt>
          <dd>
            {formatBytes(meta.length)} ({meta.length.toLocaleString()} bytes)
          </dd>
          <dt>Piece length</dt>
          <dd>
            {formatBytes(meta.pieceLength)} ({meta.pieceLength.toLocaleString()} bytes)
          </dd>
          <dt>Pieces</dt>
          <dd>{meta.pieces.length}</dd>
          {meta.announce && (
            <>
              <dt>Tracker</dt>
              <dd>{meta.announce}</dd>
            </>
          )}
          {meta.createdBy && (
            <>
              <dt>Created by</dt>
              <dd>{meta.createdBy}</dd>
            </>
          )}
          {meta.creationDate !== undefined && (
            <>
              <dt>Created</dt>
              <dd>{new Date(meta.creationDate * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC</dd>
            </>
          )}
          {meta.comment && (
            <>
              <dt>Comment</dt>
              <dd>{meta.comment}</dd>
            </>
          )}
        </dl>
      </Card>

      <Card title={meta.files.length === 1 ? "File" : `Files (${meta.files.length})`}>
        <table className="torrentview-table">
          <thead>
            <tr>
              <th>Path</th>
              <th className="num">Size</th>
              <th className="num">Starts at byte</th>
            </tr>
          </thead>
          <tbody>
            {meta.files.map((f) => (
              <tr key={f.path.join("/")}>
                <td>{meta.multiFile ? `${meta.name}/${f.path.join("/")}` : f.path.join("/")}</td>
                <td className="num">{formatBytes(f.length)}</td>
                <td className="num">{f.offset.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title={`Piece hashes (${meta.pieces.length} × SHA-1)`}>
        <p style={{ margin: "0 0 8px", fontSize: 12, color: "var(--text-muted)" }}>
          All files are joined end to end and cut into pieces of {formatBytes(meta.pieceLength)}. Each line is the SHA-1 a
          piece must have. Torrents checks every piece it receives against this list.
        </p>
        <div className="torrentview-pieces">
          <table className="torrentview-table">
            <thead>
              <tr>
                <th className="num">#</th>
                <th className="num">Bytes</th>
                <th>SHA-1</th>
              </tr>
            </thead>
            <tbody>
              {meta.pieces.map((h, i) => {
                const r = pieceRange(meta, i);
                return (
                  <tr key={i}>
                    <td className="num">{i}</td>
                    <td className="num">
                      {r.start.toLocaleString()}–{(r.end - 1).toLocaleString()}
                    </td>
                    <td>{h.match(/.{8}/g)?.join(" ")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Decoded file (bencode)">
        <pre className="torrentview-tree">{renderValue(meta.raw, "")}</pre>
      </Card>
    </div>
  );
}

const handler: FileTypeHandler = {
  id: "torrent",
  label: "BitTorrent file",
  priority: 50,
  match: (path, data) => path.toLowerCase().endsWith(".torrent") || isTorrentBytes(data),
  viewer: TorrentViewer,
  openWith: ["torrents", "fileopener"],
  icon: <TorrentIcon />,
};

export default handler;
