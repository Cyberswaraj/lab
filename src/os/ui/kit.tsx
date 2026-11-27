import { useState, type ButtonHTMLAttributes, type ComponentProps, type ReactNode, type SelectHTMLAttributes } from "react";
import { os } from "../api";
import type { AppArgs, Profile } from "../types";
import { Icon } from "./icons";

/*
 * Shared UI kit. Apps, sites and lessons use these instead of styling their own controls.
 * Styles: src/styles/kit.css (classes prefixed kit-). Menus and dialogs live in ./overlays (re-exported here).
 */

export { Icon } from "./icons";
export type { IconName } from "./icons";
export { closeMenu, dialog, DialogFrame, fileIcon, formatBytes, openMenu, type MenuItem } from "./overlays";

const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(" ");

/* ---------------- Buttons ---------------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  icon?: ReactNode;
  /** Icon after the label (e.g. an arrow). */
  trailing?: ReactNode;
};

export function Button({ variant = "secondary", size = "md", icon, trailing, className, children, ...rest }: ButtonProps) {
  return (
    <button type="button" className={cx("kit-btn", `kit-btn-${variant}`, size !== "md" && `kit-btn-${size}`, className)} {...rest}>
      {icon && <span className="kit-btn-icon">{icon}</span>}
      {children !== undefined && children !== null && <span>{children}</span>}
      {trailing && <span className="kit-btn-icon">{trailing}</span>}
    </button>
  );
}

/** Square icon-only button. `label` is the tooltip and the accessible name. */
export function IconButton({
  label,
  icon,
  active,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: ReactNode; active?: boolean }) {
  return (
    <button type="button" className={cx("kit-iconbtn", active && "is-active", className)} title={label} aria-label={label} {...rest}>
      {icon}
    </button>
  );
}

/* ---------------- Inputs ---------------- */

export function Input({ className, mono, ...rest }: ComponentProps<"input"> & { mono?: boolean }) {
  return <input className={cx("kit-input", mono && "kit-mono", className)} spellCheck={false} {...rest} />;
}

export function TextArea({ className, mono, ...rest }: ComponentProps<"textarea"> & { mono?: boolean }) {
  return <textarea className={cx("kit-input kit-textarea", mono && "kit-mono", className)} spellCheck={false} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={cx("kit-select", className)}>
      <select {...rest}>{children}</select>
      <Icon.chevronDown />
    </span>
  );
}

/** Label + control + hint/error, stacked. */
export function Field({ label, hint, error, children }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode }) {
  return (
    <label className="kit-field">
      <span className="kit-field-label">{label}</span>
      {children}
      {error ? <span className="kit-field-error">{error}</span> : hint ? <span className="kit-field-hint">{hint}</span> : null}
    </label>
  );
}

/* ---------------- Layout ---------------- */

/** Horizontal bar at the top of an app window. */
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("kit-toolbar", className)}>{children}</div>;
}
export const ToolbarSpacer = () => <span className="kit-grow" />;
export const ToolbarDivider = () => <span className="kit-toolbar-divider" />;

/** Thin bar at the bottom of an app window. */
export function StatusBar({ children }: { children: ReactNode }) {
  return <div className="kit-statusbar">{children}</div>;
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { id: T; label: ReactNode; icon?: ReactNode }[];
  value: T;
  onChange(id: T): void;
  className?: string;
}) {
  return (
    <div className={cx("kit-tabs", className)} role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === value} className={cx("kit-tab", t.id === value && "is-active")} onClick={() => onChange(t.id)}>
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Card({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("kit-card", className)}>
      {(title || actions) && (
        <header className="kit-card-head">
          <h3>{title}</h3>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

/** Empty-state block: icon, title, short text, optional action. */
export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="kit-empty">
      {icon && <div className="kit-empty-icon">{icon}</div>}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/* ---------------- Status ---------------- */

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "accent" | "highlight" | "ok" | "bad"; children: ReactNode }) {
  return <span className={cx("kit-badge", `kit-badge-${tone}`)}>{children}</span>;
}

/** Verification result line: green tick or red cross. Use for hash checks and signature verification. */
export function Verdict({ ok, children, detail }: { ok: boolean; children: ReactNode; detail?: ReactNode }) {
  return (
    <div className={cx("kit-verdict", ok ? "is-ok" : "is-bad")} role="status">
      {ok ? <Icon.checkCircle /> : <Icon.xCircle />}
      <div>
        <strong>{children}</strong>
        {detail && <div className="kit-verdict-detail">{detail}</div>}
      </div>
    </div>
  );
}

export function Callout({ tone = "tip", title, children }: { tone?: "tip" | "warn" | "ok" | "bad"; title?: ReactNode; children: ReactNode }) {
  const icon = tone === "warn" ? <Icon.alert /> : tone === "ok" ? <Icon.checkCircle /> : tone === "bad" ? <Icon.xCircle /> : <Icon.info />;
  return (
    <div className={cx("kit-callout", `kit-callout-${tone}`)}>
      {icon}
      <div>
        {title && <strong className="kit-callout-title">{title}</strong>}
        {children}
      </div>
    </div>
  );
}

export const Spinner = ({ size = 16 }: { size?: number }) => <span className="kit-spinner" style={{ width: size, height: size }} aria-label="Working" />;

export function Progress({ value, tone = "accent" }: { value: number; tone?: "accent" | "ok" | "highlight" }) {
  return (
    <div className="kit-progress">
      <div className={cx("kit-progress-bar", `is-${tone}`)} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

/* ---------------- Crypto-ish text ---------------- */

/** Split a long hex string (hash, fingerprint) into groups. */
export const groupHex = (hex: string, size = 8) => hex.match(new RegExp(`.{1,${size}}`, "g")) ?? [];

/**
 * A hash, key fingerprint or other long hex value: mono, in readable groups, wraps nicely, with a copy button.
 * `compare` highlights groups that differ from another value (for "does it match?" teaching).
 */
export function Hash({
  value,
  group = 8,
  copy = true,
  label,
  compare,
  tone,
}: {
  value: string;
  group?: number;
  copy?: boolean;
  label?: ReactNode;
  compare?: string;
  tone?: "ok" | "bad";
}) {
  const groups = groupHex(value, group);
  const other = compare ? groupHex(compare, group) : null;
  return (
    <div className={cx("kit-hash", tone && `is-${tone}`)}>
      {label && <span className="kit-hash-label">{label}</span>}
      <code className="kit-hash-value">
        {groups.map((g, i) => (
          <span key={i} className={other && other[i] !== g ? "is-diff" : undefined}>
            {g}
          </span>
        ))}
      </code>
      {copy && <CopyButton text={value} />}
    </div>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      className="kit-copy"
      label={done ? "Copied" : label}
      icon={done ? <Icon.check /> : <Icon.copy />}
      onClick={() => {
        void navigator.clipboard?.writeText(text).catch(() => undefined);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    />
  );
}

/** Keyboard key: <Kbd>Ctrl</Kbd>+<Kbd>S</Kbd> */
export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="kit-kbd">{children}</kbd>;

/** Inline code / command in prose: <Code>sha256sum file.apk</Code> */
export const Code = ({ children }: { children: ReactNode }) => <code className="kit-code">{children}</code>;

/** A command block for lessons, with a copy button. */
export function CommandBlock({ children }: { children: string }) {
  return (
    <div className="kit-command">
      <span className="kit-command-prompt">$</span>
      <code>{children}</code>
      <CopyButton text={children} />
    </div>
  );
}

/* ---------------- People and apps ---------------- */

export function Avatar({ profile, size = 28 }: { profile: Pick<Profile, "name" | "colour">; size?: number }) {
  return (
    <span className="kit-avatar" style={{ background: profile.colour, width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {(profile.name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

/** Button that opens an app (for lesson text): <OpenApp app="files">Open Files</OpenApp> */
export function OpenApp({ app, args, children }: { app: string; args?: AppArgs; children: ReactNode }) {
  return (
    <button type="button" className="kit-openapp" onClick={() => os.openApp(app, args)}>
      {children}
      <Icon.arrowRight />
    </button>
  );
}
