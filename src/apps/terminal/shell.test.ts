import { describe, expect, it } from "vitest";
import type { Entry, Vfs } from "../../os/types";
import { complete, parse, tokenize } from "./shell";

const names = ["note.txt", "note.txt.gpg", "Documents"];
const fakeFs = {
  resolve: (p: string, cwd = "/home/a") => (p === "." ? cwd : p.startsWith("/") ? p : `${cwd}/${p}`.replace(/\/$/, "")),
  stat: (p: string) => ({ kind: "dir", path: p, name: "", mtime: 0 }) as Entry,
  list: () => names.map((n) => ({ kind: n === "Documents" ? "dir" : "file", name: n, path: "", mtime: 0 }) as Entry),
} as unknown as Vfs;

describe("shell parsing", () => {
  it("handles quotes, escapes and operators", () => {
    expect(tokenize(`echo "a b" 'c d' e\\ f > out.txt`).map((t) => t.v)).toEqual(["echo", "a b", "c d", "e f", ">", "out.txt"]);
    const p = parse("cat a | sha256sum >> sums && ls; pwd");
    expect(p).toHaveLength(3);
    expect(p[0].stages[1].redirect).toEqual({ path: "sums", append: true });
    expect(p[1].join).toBe("&&");
  });
  it("reports syntax errors", () => {
    expect(() => parse("echo hi >")).toThrow(/syntax error/);
    expect(() => parse('echo "open')).toThrow(/missing closing/);
  });
});

describe("tab completion", () => {
  it("completes commands and file names", () => {
    expect(complete("sha", "/home/a", fakeFs, ["sha256sum", "sha1sum"]).input).toBe("sha");
    expect(complete("sha2", "/home/a", fakeFs, ["sha256sum", "sha1sum"]).input).toBe("sha256sum ");
    expect(complete("cat no", "/home/a", fakeFs, []).input).toBe("cat note.txt");
    expect(complete("cd Doc", "/home/a", fakeFs, []).input).toBe("cd Documents/");
  });
});
