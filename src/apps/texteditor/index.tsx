import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { decodeLossy, looksLikeText } from "../../filetypes/detect";
import { os } from "../../os/api";
import { Button, Callout, Icon, StatusBar, Toolbar, ToolbarDivider, ToolbarSpacer, dialog } from "../../os/ui/kit";
import type { AppManifest, AppProps, Path } from "../../os/types";
import { confirmDiscard } from "../../os/windows";
import "./texteditor.css";

/*
 * Text Editor: write and save plain .txt files. Opening a binary file (e.g. an encrypted .gpg) shows what a text
 * editor really sees: gibberish. Saving that would destroy the file, so the editor stays read-only unless asked.
 */

const dirOf = (p: Path) => p.slice(0, p.lastIndexOf("/")) || "/";
const nameOf = (p: Path) => p.split("/").pop() ?? p;

function load(path: Path) {
  const data = os.fs.read(path);
  return { text: decodeLossy(data), binary: !looksLikeText(data) };
}

function TextEditor({ args, setTitle, setUnsavedDocument, close }: AppProps) {
  const [path, setPath] = useState<Path | undefined>();
  const [text, setText] = useState("");
  const [saved, setSaved] = useState("");
  const [binary, setBinary] = useState(false);
  const [editBinary, setEditBinary] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const dirty = text !== saved;
  const documentName = path ? nameOf(path) : "this new file";
  useLayoutEffect(() => setUnsavedDocument(dirty ? documentName : undefined), [dirty, documentName, setUnsavedDocument]);

  const openPath = useCallback((p: Path) => {
    try {
      const r = load(p);
      setPath(p);
      setText(r.text);
      setSaved(r.text);
      setBinary(r.binary);
      setEditBinary(false);
    } catch {
      os.notify(`Can't open ${p}`, { kind: "error" });
    }
  }, []);

  useEffect(() => {
    if (args.path) openPath(args.path);
  }, [args.path, openPath]);

  useEffect(() => {
    setTitle(`${dirty ? "• " : ""}${path ? nameOf(path) : "Untitled"} – Text Editor`);
  }, [path, dirty, setTitle]);

  const canReplace = async () => !dirty || (await confirmDiscard([documentName]));

  const saveAs = async () => {
    const target = await dialog.pickFile({
      title: "Save as",
      mode: "save",
      dir: path ? dirOf(path) : `${os.fs.home()}/Documents`,
      name: path ? nameOf(path) : "note.txt",
      confirmLabel: "Save",
    });
    if (!target) return false;
    if (target !== path && os.fs.exists(target)) {
      const ok = await dialog.confirm({ title: `Replace ${nameOf(target)}?`, body: "A file with that name already exists.", confirmLabel: "Replace", danger: true });
      if (!ok) return false;
    }
    write(target);
    return true;
  };

  const write = (target: Path) => {
    os.fs.write(target, text);
    setPath(target);
    setSaved(text);
    setBinary(false);
    os.notify(`Saved ${nameOf(target)}`, { kind: "success" });
  };

  const save = async () => {
    if (!path) return saveAs();
    if (binary) {
      const ok = await dialog.confirm({
        title: "Save over a binary file?",
        body: "This file is not text. Saving it from a text editor replaces its bytes with the gibberish you see, and the original is lost. Use Save as… to keep the original.",
        confirmLabel: "Overwrite anyway",
        danger: true,
      });
      if (!ok) return false;
    }
    write(path);
    return true;
  };

  const newFile = async () => {
    if (!(await canReplace())) return;
    setPath(undefined);
    setText("");
    setSaved("");
    setBinary(false);
    area.current?.focus();
  };

  const open = async () => {
    if (!(await canReplace())) return;
    const p = await dialog.pickFile({ title: "Open a file", mode: "open", dir: path ? dirOf(path) : os.fs.home() });
    if (p) {
      openPath(p);
      os.emit({ type: "file:opened", path: p, app: "texteditor" });
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void (e.shiftKey ? saveAs() : save());
    }
    if (e.key === "Tab" && !e.shiftKey && area.current && e.target === area.current) {
      e.preventDefault();
      const el = area.current;
      const { selectionStart: a, selectionEnd: b } = el;
      const next = text.slice(0, a) + "  " + text.slice(b);
      setText(next);
      requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
    }
  };

  const readOnly = binary && !editBinary;
  const lines = text ? text.split("\n").length : 0;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="texteditor" onKeyDown={onKey}>
      <Toolbar>
        <Button size="sm" variant="ghost" icon={<Icon.filePlus />} onClick={newFile}>
          New
        </Button>
        <Button size="sm" variant="ghost" icon={<Icon.open />} onClick={open}>
          Open…
        </Button>
        <ToolbarDivider />
        <Button size="sm" variant={dirty && !binary ? "primary" : "secondary"} icon={<Icon.save />} onClick={save} disabled={readOnly}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={saveAs} disabled={readOnly}>
          Save as…
        </Button>
        <ToolbarSpacer />
        {path && (
          <Button size="sm" variant="ghost" icon={<Icon.binary />} onClick={() => os.openFile(path, "fileopener")} title="See the raw bytes in File Opener">
            View bytes
          </Button>
        )}
      </Toolbar>
      {binary && (
        <div className="texteditor-warn">
          <Callout tone="warn" title="This file is not text">
            It's made of raw bytes (for example encrypted data), so it shows up as gibberish here. That's expected: you need
            the right program and key to read it. Editing it here would break it.
            {readOnly && (
              <>
                {" "}
                <button className="texteditor-link" onClick={() => setEditBinary(true)}>
                  Edit anyway
                </button>
              </>
            )}
          </Callout>
        </div>
      )}
      <textarea
        ref={area}
        className={`texteditor-area${binary ? " is-binary" : ""}`}
        value={text}
        readOnly={readOnly}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        autoFocus
        placeholder="Start typing…"
        aria-label="File contents"
      />
      <StatusBar>
        <span className="texteditor-path">{path ?? "Not saved yet"}</span>
        <ToolbarSpacer />
        <span>
          {lines} lines · {words} words · {text.length} characters
        </span>
        <span>{readOnly ? "Read-only" : dirty ? "Unsaved" : "Saved"}</span>
        <Button size="sm" variant="ghost" onClick={close}>
          Close
        </Button>
      </StatusBar>
    </div>
  );
}

const manifest: AppManifest = {
  id: "texteditor",
  name: "Text Editor",
  icon: <Icon.editor />,
  component: TextEditor,
  defaultSize: { width: 720, height: 500 },
  order: 40,
};

export default manifest;
