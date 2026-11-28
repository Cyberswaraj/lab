import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { NostrEvent } from "../../crypto/wallet";
import { displayName, ingestProfile, KIND_NAMES, kindName, loadProfiles, timeAgo, useProfileMeta } from "../../nostr/events";
import { useMyKeys } from "../../nostr/identity";
import { shortNpub } from "../../nostr/nip19";
import { fetchEvents, seenOn, subscribe, useRelayLog, type Frame } from "../../nostr/pool";
import { parseRelayAddress, RELAY_ADDRESS_HELP } from "../../nostr/relay-address";
import { EventJson, Json, NeedsIdentity } from "../../nostr/ui";
import { FrameLog } from "../../nostr/ui";
import { os } from "../../os/api";
import type { AppProps, NostrFilter } from "../../os/types";
import { Badge, Button, Empty, Input, Tabs, TextArea, Toolbar, ToolbarSpacer } from "../../os/ui/kit";
import { EMPTY_FORM, filterToForm, formToFilter, fromLocalInput, parseEventId, parseFilterJson, parsePubkey, parseTag, type FilterForm } from "./filter";
import { PublishPanel } from "./Publish";
import { CLIENT, setI, useInspector, useRelayChoice } from "./state";

/*
 * Relay Inspector: a developer tool for the Nostr protocol. Pick relays, build a filter (or type it as JSON),
 * send REQ / CLOSE, look at every event and frame; sign and send raw events (and tampered ones) in Publish.
 */

const statusTone = { open: "ok", connecting: "highlight", closed: "neutral", error: "bad" } as const;

/* ---------------- relay picker ---------------- */

function relayCounts(frames: Frame[], subId: string | undefined) {
  const out: Record<string, { events: number; eose: boolean; closed?: string }> = {};
  if (!subId) return out;
  for (const f of frames) {
    if (f.dir !== "in" || f.data[1] !== subId) continue;
    const c = (out[f.relay] ??= { events: 0, eose: false });
    if (f.data[0] === "EVENT") c.events++;
    else if (f.data[0] === "EOSE") c.eose = true;
    else if (f.data[0] === "CLOSED") c.closed = String(f.data[2] ?? "");
  }
  return out;
}

function RelayPicker() {
  const { all, selected, adhoc } = useRelayChoice();
  const status = useRelayLog((s) => s.status);
  const frames = useRelayLog((s) => s.frames);
  const run = useInspector((s) => s.run);
  const counts = useMemo(() => relayCounts(frames, run?.subId), [frames, run?.subId]);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const add = () => {
    const u = parseRelayAddress(url);
    if (!u) return setError(RELAY_ADDRESS_HELP);
    setI((s) => ({ adhoc: s.adhoc.includes(u) ? s.adhoc : [...s.adhoc, u], off: s.off.filter((x) => x !== u) }));
    setUrl("");
    setError("");
  };
  return (
    <section className="inspector-section">
      <h3>Relays</h3>
      {all.length === 0 && <p className="inspector-muted">No relays yet. Add one below.</p>}
      <ul className="inspector-relays">
        {all.map((u) => {
          const st = status[u];
          const c = counts[u];
          return (
            <li key={u}>
              <label>
                <input type="checkbox" checked={selected.includes(u)} onChange={(e) => setI((s) => ({ off: e.target.checked ? s.off.filter((x) => x !== u) : [...s.off, u] }))} />
                <span className="inspector-relay-url" title={u}>
                  {u.replace(/^wss?:\/\//, "")}
                </span>
              </label>
              {adhoc.includes(u) && (
                <button className="inspector-x" title="Remove this session-only relay" onClick={() => setI((s) => ({ adhoc: s.adhoc.filter((x) => x !== u) }))}>
                  ×
                </button>
              )}
              <span className="inspector-relay-meta">
                {c && run?.relays.includes(u) && (
                  <span className="inspector-count" title="Events this relay sent for the current subscription">
                    {c.events} ev{c.eose ? " · EOSE" : ""}
                    {c.closed !== undefined ? " · CLOSED" : ""}
                  </span>
                )}
                {st ? <Badge tone={statusTone[st]}>{st}</Badge> : <Badge>idle</Badge>}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="inspector-row">
        <Input mono placeholder="ws://localhost:7777" value={url} aria-invalid={!!error} onChange={(e) => { setUrl(e.target.value); setError(""); }} onKeyDown={(e) => e.key === "Enter" && add()} />
        <Button size="sm" onClick={add}>
          Add
        </Button>
      </div>
      {error && <p className="inspector-error" role="alert">{error}</p>}
      <p className="inspector-muted">Relays added here are for this session only. Your saved relay list is shared by all Nostr apps.</p>
    </section>
  );
}

/* ---------------- filter builder ---------------- */

function ChipField({
  label,
  values,
  onChange,
  parse,
  render,
  placeholder,
  extra,
}: {
  label: ReactNode;
  values: string[];
  onChange(v: string[]): void;
  parse(s: string): string | undefined;
  render?(v: string): ReactNode;
  placeholder: string;
  extra?: ReactNode;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const add = () => {
    const items = text.split(/[\s,]+/).filter(Boolean);
    if (!items.length) return;
    const bad = items.filter((i) => !parse(i));
    const good = items.map(parse).filter((x): x is string => !!x);
    onChange([...new Set([...values, ...good])]);
    setError(bad.length ? `Not understood: ${bad.join(", ")}` : "");
    setText(bad.join(" "));
  };
  return (
    <div className="inspector-field">
      <span className="inspector-label">{label}</span>
      {values.length > 0 && (
        <div className="inspector-chips">
          {values.map((v) => (
            <span key={v} className="inspector-chip" title={v}>
              {render ? render(v) : v}
              <button onClick={() => onChange(values.filter((x) => x !== v))} aria-label="Remove">
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="inspector-row">
        <Input mono placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} onBlur={add} />
        {extra}
      </div>
      {error && <span className="inspector-error">{error}</span>}
    </div>
  );
}

const PubkeyChip = ({ pk }: { pk: string }) => {
  const meta = useProfileMeta(pk);
  return <>{displayName(meta, shortNpub(pk))}</>;
};

function FilterBuilder() {
  const form = useInspector((s) => s.form);
  const keys = useMyKeys();
  const set = (patch: Partial<FilterForm>) => setI((s) => ({ form: { ...s.form, ...patch } }));
  const [otherKind, setOtherKind] = useState("");
  const known = Object.keys(KIND_NAMES).map(Number);
  const toggleKind = (k: number) => set({ kinds: form.kinds.includes(k) ? form.kinds.filter((x) => x !== k) : [...form.kinds, k].sort((a, b) => a - b) });
  return (
    <div className="inspector-form">
      <div className="inspector-field">
        <span className="inspector-label">kinds</span>
        <div className="inspector-kinds">
          {[...new Set([...known, ...form.kinds])].map((k) => (
            <button key={k} className={`inspector-kind${form.kinds.includes(k) ? " is-on" : ""}`} onClick={() => toggleKind(k)} title={kindName(k)}>
              <b>{k}</b> {KIND_NAMES[k] ? kindName(k).replace(/ \(.*\)/, "") : ""}
            </button>
          ))}
        </div>
        <div className="inspector-row">
          <Input
            mono
            type="number"
            min={0}
            placeholder="other kind number"
            value={otherKind}
            onChange={(e) => setOtherKind(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && /^\d+$/.test(otherKind)) {
                const k = Number(otherKind);
                if (!form.kinds.includes(k)) toggleKind(k);
                setOtherKind("");
              }
            }}
          />
        </div>
      </div>
      <ChipField
        label="authors"
        values={form.authors}
        onChange={(authors) => set({ authors })}
        parse={parsePubkey}
        render={(pk) => <PubkeyChip pk={pk} />}
        placeholder="npub1… or hex"
        extra={
          <Button size="sm" disabled={!keys || form.authors.includes(keys.pubkeyHex)} onClick={() => keys && set({ authors: [...form.authors, keys.pubkeyHex] })}>
            me
          </Button>
        }
      />
      <ChipField label="ids" values={form.ids} onChange={(ids) => set({ ids })} parse={parseEventId} render={(v) => v.slice(0, 12) + "…"} placeholder="note1… or hex event id" />
      <ChipField label={<>#t <i>hashtag</i></>} values={form.t} onChange={(t) => set({ t })} parse={parseTag} placeholder="nostr" />
      <ChipField label={<>#p <i>mentions a person</i></>} values={form.p} onChange={(p) => set({ p })} parse={parsePubkey} render={(pk) => <PubkeyChip pk={pk} />} placeholder="npub1… or hex" />
      <ChipField label={<>#e <i>refers to an event</i></>} values={form.e} onChange={(e) => set({ e })} parse={parseEventId} render={(v) => v.slice(0, 12) + "…"} placeholder="note1… or hex" />
      <div className="inspector-grid2">
        <label className="inspector-field">
          <span className="inspector-label">since</span>
          <Input type="datetime-local" value={form.since} onChange={(e) => set({ since: e.target.value })} />
          {form.since && <span className="inspector-muted">= {fromLocalInput(form.since)}</span>}
        </label>
        <label className="inspector-field">
          <span className="inspector-label">until</span>
          <Input type="datetime-local" value={form.until} onChange={(e) => set({ until: e.target.value })} />
          {form.until && <span className="inspector-muted">= {fromLocalInput(form.until)}</span>}
        </label>
      </div>
      <label className="inspector-field">
        <span className="inspector-label">limit</span>
        <Input type="number" min={0} value={form.limit} onChange={(e) => set({ limit: e.target.value })} />
      </label>
      <Button size="sm" variant="ghost" onClick={() => set(EMPTY_FORM)}>
        Reset form
      </Button>
    </div>
  );
}

/** The filters that would be sent now, or errors from the JSON editor. */
export function useCurrentFilters(): { filters: NostrFilter[]; errors: string[] } {
  const form = useInspector((s) => s.form);
  const jsonMode = useInspector((s) => s.jsonMode);
  const jsonText = useInspector((s) => s.jsonText);
  return useMemo(() => (jsonMode ? parseFilterJson(jsonText) : { filters: [formToFilter(form)], errors: [] }), [form, jsonMode, jsonText]);
}

function FilterSection() {
  const jsonMode = useInspector((s) => s.jsonMode);
  const jsonText = useInspector((s) => s.jsonText);
  const { filters, errors } = useCurrentFilters();
  const toJson = () => setI((s) => ({ jsonMode: true, jsonText: JSON.stringify([formToFilter(s.form)], null, 2) }));
  const toForm = () => {
    const back = filters.length === 1 ? filterToForm(filters[0]) : undefined;
    if (back) setI({ jsonMode: false, form: back });
    else os.notify(errors.length ? "Fix the JSON first." : "This filter has fields (or several filters) the form can't show; keep editing it as JSON.", { kind: "error" });
  };
  return (
    <section className="inspector-section">
      <div className="inspector-section-head">
        <h3>Filter</h3>
        <Button size="sm" variant="ghost" onClick={jsonMode ? toForm : toJson}>
          {jsonMode ? "Back to the form" : "Edit as JSON"}
        </Button>
      </div>
      {jsonMode ? (
        <>
          <p className="inspector-muted">A list of filters. A relay sends events that match any of them.</p>
          <TextArea mono className="inspector-json-edit" value={jsonText} onChange={(e) => setI({ jsonText: e.target.value })} rows={12} />
          {errors.length > 0 ? (
            <ul className="inspector-errors">
              {errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          ) : (
            <p className="inspector-ok">Valid: {filters.length} filter{filters.length === 1 ? "" : "s"}.</p>
          )}
        </>
      ) : (
        <>
          <FilterBuilder />
          <span className="inspector-label">What will be sent</span>
          <Json value={["REQ", "<subscription id>", ...filters]} />
        </>
      )}
    </section>
  );
}

/* ---------------- results ---------------- */

function preview(ev: NostrEvent): string {
  if (ev.kind === 0) {
    try {
      const m = JSON.parse(ev.content);
      return `profile: ${m.display_name || m.name || "(no name)"}${m.about ? ` · ${m.about}` : ""}`;
    } catch {
      return "profile (unreadable JSON)";
    }
  }
  if (ev.kind === 3) return `follows ${ev.tags.filter((t) => t[0] === "p").length} people`;
  if (ev.kind === 7) return `reaction "${ev.content || "+"}"`;
  if (ev.kind === 6) return "repost";
  return ev.content.replace(/\s+/g, " ").slice(0, 160) || "(empty)";
}

function ResultRow({ ev, active }: { ev: NostrEvent; active: boolean }) {
  const meta = useProfileMeta(ev.pubkey);
  return (
    <button className={`inspector-result${active ? " is-active" : ""}`} onClick={() => setI({ selected: ev.id })}>
      <span className="inspector-result-head">
        <Badge tone={ev.kind === 1 ? "highlight" : ev.kind === 0 ? "ok" : "neutral"}>{ev.kind}</Badge>
        <strong>{displayName(meta, shortNpub(ev.pubkey))}</strong>
        <span className="inspector-muted">{timeAgo(ev.created_at)}</span>
      </span>
      <span className="inspector-result-body">{preview(ev)}</span>
    </button>
  );
}

function Results() {
  const events = useInspector((s) => s.events);
  const selected = useInspector((s) => s.selected);
  const run = useInspector((s) => s.run);
  const ev = events.find((e) => e.id === selected);
  const authors = useMemo(() => [...new Set(events.map((e) => e.pubkey))], [events]);
  useEffect(() => {
    if (authors.length && run) void loadProfiles(authors, CLIENT, run.relays);
  }, [authors, run]);
  return (
    <div className="inspector-results">
      <div className="inspector-list">
        {events.length === 0 ? (
          <Empty title={run ? (run.done ? "No matching events" : "Waiting for relays…") : "No results yet"}>
            {run ? "Relays send stored events that match, then EOSE (end of stored events)." : "Build a filter on the left, then press Send REQ."}
          </Empty>
        ) : (
          events.map((e) => <ResultRow key={e.id} ev={e} active={e.id === selected} />)
        )}
      </div>
      <div className="inspector-detail">
        {ev ? (
          <>
            <EventJson event={ev} client={CLIENT} />
            <p className="inspector-muted">Seen on: {seenOn(ev.id).map((r) => r.replace(/^wss?:\/\//, "")).join(", ") || "?"}</p>
          </>
        ) : (
          <Empty title="Pick an event">Its raw JSON shows here, with a check of its id and signature.</Empty>
        )}
      </div>
    </div>
  );
}

/* ---------------- query actions ---------------- */

function stopRun() {
  const run = useInspector.getState().run;
  if (run?.sub) run.sub.close();
  if (run) setI({ run: { ...run, sub: null } });
}

function QueryBar() {
  const { selected } = useRelayChoice();
  const { filters, errors } = useCurrentFilters();
  const run = useInspector((s) => s.run);
  const count = useInspector((s) => s.events.length);
  const [busy, setBusy] = useState(false);
  const ready = selected.length > 0 && errors.length === 0 && filters.length > 0;

  const live = () => {
    stopRun();
    setI({ events: [], selected: null });
    let buf: NostrEvent[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      const add = buf;
      buf = [];
      setI((s) => (s.run?.subId === sub.id ? { events: [...add.sort((a, b) => b.created_at - a.created_at), ...s.events].slice(0, 1000) } : {}));
    };
    const sub = subscribe({
      client: CLIENT,
      relays: selected,
      filters,
      onEvent: (ev) => {
        if (ev.kind === 0) ingestProfile(ev);
        buf.push(ev);
        timer ??= setTimeout(flush, 50);
      },
      onEose: () => setI((s) => (s.run?.subId === sub.id ? { run: { ...s.run, done: true } } : {})),
    });
    setI({ run: { subId: sub.id, mode: "live", relays: selected, sub, done: false, started: Date.now() } });
  };

  const once = async () => {
    stopRun();
    setI({ events: [], selected: null });
    setBusy(true);
    // fetchEvents sends the REQ synchronously: read its subscription id from the frame log to count per relay.
    const before = useRelayLog.getState().frames.at(-1)?.seq ?? 0;
    const pending = fetchEvents({ client: CLIENT, relays: selected, filters });
    const req = useRelayLog.getState().frames.find((f) => f.seq > before && f.dir === "out" && f.client === CLIENT && f.data[0] === "REQ");
    const subId = String(req?.data[1] ?? "?");
    setI({ run: { subId, mode: "once", relays: selected, sub: null, done: false, started: Date.now() } });
    const events = await pending;
    events.filter((e) => e.kind === 0).forEach(ingestProfile);
    setI((s) => (s.run?.subId === subId ? { events, run: { ...s.run, done: true } } : {}));
    setBusy(false);
  };

  const status = !run
    ? "Not subscribed"
    : run.sub
      ? run.done
        ? "Subscription open: stored events done (EOSE), new ones arrive live"
        : "Subscription open: receiving stored events…"
      : run.mode === "once"
        ? run.done
          ? "Fetched once: got EOSE, sent CLOSE"
          : "Fetching once…"
        : "Closed (CLOSE sent)";

  return (
    <Toolbar className="inspector-bar">
      <Button variant="primary" disabled={!ready} onClick={live} title="Open a subscription and keep it open">
        Send REQ
      </Button>
      <Button disabled={!run?.sub} onClick={stopRun} title="Send CLOSE for the open subscription">
        Close
      </Button>
      <Button disabled={!ready || busy} onClick={() => void once()} title="REQ, wait for EOSE, then CLOSE">
        Fetch once
      </Button>
      <span className="inspector-status">
        {status}
        {run && <code> · {run.subId}</code>}
      </span>
      <ToolbarSpacer />
      <span className="inspector-counter">
        <b>{count}</b> events
      </span>
      {!selected.length && <Badge tone="bad">no relay ticked</Badge>}
      {errors.length > 0 && <Badge tone="bad">filter has errors</Badge>}
    </Toolbar>
  );
}

function Wire() {
  const open = useInspector((s) => s.wireOpen);
  return (
    <div className={`inspector-wire${open ? " is-open" : ""}`}>
      <button className="inspector-wire-head" onClick={() => setI({ wireOpen: !open })}>
        <span>{open ? "▾" : "▸"} Wire</span>
        <span className="inspector-muted">every message between the inspector and the relays: → sent, ← received (click one to open it)</span>
      </button>
      {open && <FrameLog client={CLIENT} height={170} />}
    </div>
  );
}

/* ---------------- app ---------------- */

export function InspectorApp(_: AppProps) {
  const tab = useInspector((s) => s.tab);
  useEffect(() => () => stopRun(), []);
  return (
    <div className="inspector">
      <Toolbar>
        <Tabs
          tabs={[
            { id: "query", label: "Query" },
            { id: "publish", label: "Publish" },
          ]}
          value={tab}
          onChange={(t) => setI({ tab: t })}
        />
        <ToolbarSpacer />
        <span className="inspector-muted">Talks NIP-01 to real relays</span>
      </Toolbar>
      <div className="inspector-body">
        <aside className="inspector-side">
          <RelayPicker />
          {tab === "query" && <FilterSection />}
        </aside>
        <main className="inspector-main">
          {tab === "query" ? (
            <>
              <QueryBar />
              <Results />
            </>
          ) : (
            <div className="inspector-publish-wrap">
              <NeedsIdentity client="the Relay Inspector">
                <PublishPanel />
              </NeedsIdentity>
            </div>
          )}
          <Wire />
        </main>
      </div>
    </div>
  );
}
