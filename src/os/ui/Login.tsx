import { useEffect, useRef, useState } from "react";
import { login, os, useProfiles, useSession } from "../api";
import { AVATAR_COLOURS, hasPassword, suggestUsername, useUsers, validateUsername } from "../profiles";
import { labMailAddress } from "../mail-address";
import type { Profile } from "../types";
import { Avatar, Button, Field, Icon, Input } from "./kit";
import { ThemeToggle } from "./ThemeToggle";
import { DialogFrame, dialog } from "./overlays";

/* First-run setup ("Create your user") and the login screen. Nothing else renders until someone logs in. */

export function Logo({ size = 36 }: { size?: number }) {
  return <img className="login-logo" src="/favicon.svg" width={size} height={size} alt="" />;
}

/** The create-user form, used by first-run setup, the login screen and the "Create user" dialog. */
export function CreateUserForm({
  submitLabel,
  onCreated,
  onCancel,
  autoFocus = true,
}: {
  submitLabel: string;
  onCreated(p: Profile): void;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const count = useUsers((s) => s.users.length);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [password, setPassword] = useState("");
  const [colour, setColour] = useState(AVATAR_COLOURS[count % AVATAR_COLOURS.length]);
  const [tried, setTried] = useState(false);

  const effectiveUsername = usernameEdited ? username : suggestUsername(name);
  const nameError = !name.trim() ? "Type a name." : null;
  const usernameError = validateUsername(effectiveUsername);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (nameError || usernameError) return;
    try {
      const p = os.createUser({ name: name.trim(), username: effectiveUsername, password: password || undefined, colour });
      onCreated(p);
    } catch (err) {
      os.notify(String((err as Error).message), { kind: "error" });
    }
  };

  return (
    <form className="login-form" onSubmit={submit} noValidate>
      <div className="login-form-preview">
        <Avatar profile={{ name: name || "?", colour }} size={56} />
        <div>
          <div className="login-form-preview-name">{name.trim() || "Your name"}</div>
          <div className="login-form-preview-email">{labMailAddress(effectiveUsername || "username")}</div>
        </div>
      </div>
      <Field label="Name" error={tried && nameError}>
        <Input autoFocus={autoFocus} value={name} placeholder={count === 0 ? "e.g. Priya" : "e.g. Bob"} maxLength={40} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field
        label="Username"
        error={(tried || usernameEdited) && effectiveUsername ? usernameError : tried ? usernameError : null}
        hint="Lowercase letters, digits and dashes. It names your home folder and your email address."
      >
        <Input
          mono
          value={effectiveUsername}
          placeholder="priya"
          maxLength={32}
          onChange={(e) => {
            setUsernameEdited(true);
            setUsername(e.target.value.toLowerCase());
          }}
        />
      </Field>
      <Field label="Password (optional)" hint="Practice computer: leave it empty, or pick something simple you'll remember.">
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
      </Field>
      <div className="kit-field">
        <span className="kit-field-label">Colour</span>
        <div className="login-swatches" role="radiogroup" aria-label="Avatar colour">
          {AVATAR_COLOURS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={c === colour}
              aria-label={c}
              className={`login-swatch${c === colour ? " is-active" : ""}`}
              style={{ background: c }}
              onClick={() => setColour(c)}
            />
          ))}
        </div>
      </div>
      <div className="login-form-actions">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button variant="primary" size="lg" type="submit" trailing={<Icon.arrowRight />}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** Opens the create-user form in a dialog (top bar "Create user"). Stays logged in as the current user. */
export function openCreateUserDialog() {
  return dialog.custom<Profile | null>(
    (done) => (
      <DialogFrame title="Create another user" icon={<Icon.userPlus />} width={460}>
        <p className="login-dialog-intro">A second person on this computer, with their own home folder, keys, mail and wallet.</p>
        <CreateUserForm
          submitLabel="Create user"
          onCancel={() => done(null)}
          onCreated={(p) => {
            os.notify(`${p.name} can now log in. Use the user menu (top right) to switch.`, { kind: "success" });
            done(p);
          }}
        />
      </DialogFrame>
    ),
    null,
  );
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="login-clock">
      <div className="login-clock-time">{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
      <div className="login-clock-date">{now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</div>
    </div>
  );
}

function UserTile({ p, selected, onSelect }: { p: Profile; selected: boolean; onSelect(): void }) {
  const [password, setPassword] = useState("");
  const [wrong, setWrong] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const locked = hasPassword(p.id);
  useEffect(() => {
    if (selected) input.current?.focus();
  }, [selected]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!login(p.id, password)) {
      setWrong(true);
      setPassword("");
      input.current?.focus();
    }
  };
  return (
    <div className={`login-user${selected ? " is-selected" : ""}`}>
      <button
        className="login-user-btn"
        onClick={() => {
          if (!locked) login(p.id);
          else onSelect();
        }}
      >
        <Avatar profile={p} size={44} />
        <span className="login-user-text">
          <span className="login-user-name">{p.name}</span>
          <span className="login-user-id">{p.id}</span>
        </span>
        {locked ? <Icon.lock className="login-user-lock" /> : <Icon.arrowRight className="login-user-go" />}
      </button>
      {selected && locked && (
        <form className="login-user-pass" onSubmit={submit}>
          <Input
            ref={input}
            type="password"
            placeholder="Password"
            value={password}
            className={wrong ? "is-invalid" : undefined}
            onChange={(e) => {
              setPassword(e.target.value);
              setWrong(false);
            }}
            autoComplete="current-password"
          />
          <Button variant="primary" type="submit" icon={<Icon.arrowRight />} aria-label="Log in" />
          {wrong && <span className="login-user-wrong">Wrong password. Try again.</span>}
        </form>
      )}
    </div>
  );
}

export function LoginScreen() {
  const users = useProfiles();
  const { target, mode } = useSession();
  const firstRun = users.length === 0;
  const creating = firstRun || mode === "create";

  return (
    <div className="login">
      <div className="login-glow" aria-hidden="true" />
      <header className="login-brand">
        <span className="login-brand-name"><Logo size={30} /> Cyberswaraj Lab</span>
        <ThemeToggle />
      </header>

      {creating ? (
        <div className="login-card login-card-wide">
          <div className="login-card-intro">
            <span className="login-kicker">{firstRun ? "Welcome" : "New user"}</span>
            <h1>{firstRun ? "Create your user" : "Create another user"}</h1>
            <p>
              {firstRun
                ? "This is a small computer that runs inside your browser. Like any computer, it starts by asking who you are."
                : "Each user gets their own home folder, keys, mail and wallet. Later you'll send messages between two users."}
            </p>
            <ul className="login-points">
              <li>
                <Icon.shield /> Cryptography 101 exercises stay in this browser. The websites are simulated, but the cryptography is real.
              </li>
              <li>
                <Icon.sparkle /> Nostr 101 can use lab-hosted relays. If you add a real relay, it can receive and store your signed actions.
              </li>
            </ul>
          </div>
          <CreateUserForm
            submitLabel={firstRun ? "Create user and start" : "Create and log in"}
            onCancel={firstRun ? undefined : () => useSession.setState({ mode: "login" })}
            onCreated={(p) => login(p.id)}
          />
        </div>
      ) : (
        <div className="login-center">
          <Clock />
          <div className="login-card login-card-users">
            <h1 className="login-who">Who's using the lab?</h1>
            <div className="login-users">
              {users.map((p) => (
                <UserTile key={p.id} p={p} selected={target === p.id} onSelect={() => useSession.setState({ target: p.id })} />
              ))}
            </div>
            <Button variant="ghost" icon={<Icon.userPlus />} onClick={() => useSession.setState({ mode: "create", target: null })}>
              Create another user
            </Button>
          </div>
        </div>
      )}
      <footer className="login-foot">A Cyberswaraj workshop lab · runs entirely in your browser</footer>
    </div>
  );
}
