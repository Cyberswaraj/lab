import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { NostrEvent } from "../../crypto/wallet";
import { followsOf } from "../../nostr/events";
import { useMyKeys, useMyRelays } from "../../nostr/identity";
import { toPubkeyHex } from "../../nostr/nip19";
import { compareNewest, subscribe, useRelayLog } from "../../nostr/pool";
import { AdvancedToggle, Json, NeedsIdentity } from "../../nostr/ui";
import { FrameLog } from "../../nostr/ui";
import type { AppProps } from "../../os/types";
import { Icon, Input } from "../../os/ui/kit";
import { Avatar, useName } from "./bits";
import { ChirpIcon, GearIcon, GlobeIcon } from "./icon";
import { CLIENT, Ctx, queueProfiles, type ActiveFilters, type ChirpCtx, type View } from "./state";
import { GlobalView, HomeView, ProfileView, SettingsView } from "./views";

export function ChirpApp(props: AppProps) {
  return (
    <div className="chirp">
      <NeedsIdentity client="Chirp">
        <Chirp {...props} />
      </NeedsIdentity>
    </div>
  );
}

const TITLES = { home: "Home", global: "Global", profile: "Profile", settings: "Settings" } as const;

function Chirp({ args, setTitle }: AppProps) {
  const keys = useMyKeys()!;
  const me = keys.pubkeyHex;
  const relays = useMyRelays();
  const readKey = relays
    .filter((r) => r.read)
    .map((r) => r.url)
    .join(" ");
  const [view, setView] = useState<View>({ type: "home" });
  const [advanced, setAdvanced] = useState(false);
  const [follows, setFollows] = useState<string[] | undefined>(undefined);
  const [receivedList, setReceivedList] = useState<NostrEvent>();
  const [active, setActive] = useState<ActiveFilters | null>(null);
  const [search, setSearch] = useState("");
  const [searchError, setSearchError] = useState(false);

  // Open a profile passed in by another app: os.openApp("chirp", { pubkey: "npub1…" }).
  useEffect(() => {
    const p = typeof args.pubkey === "string" ? toPubkeyHex(args.pubkey) : undefined;
    if (p) setView({ type: "profile", pubkey: p });
  }, [args.pubkey]);

  // Keep Home in sync with kind-3 events published by the other clients.
  useEffect(() => {
    setReceivedList(undefined);
    setFollows(undefined);
    queueProfiles([me]);
    if (!readKey) { setFollows([]); return; }
    let latest: NostrEvent | undefined;
    const sub = subscribe({ client: CLIENT, relays: readKey.split(" "), filters: [{ kinds: [3], authors: [me], limit: 1 }],
      onEvent: (event) => {
        if (event.kind !== 3 || event.pubkey !== me || (latest && compareNewest(latest, event) <= 0)) return;
        latest = event;
        const f = followsOf(event);
        setReceivedList(event);
        setFollows(f);
        queueProfiles([me, ...f]);
      },
      onEose: () => { if (!latest) setFollows((current) => current ?? []); },
    });
    return sub.close;
  }, [me, readKey]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    setTitle(`Chirp — ${TITLES[view.type]}`);
  }, [view.type]);

  const ctx: ChirpCtx = useMemo(
    () => ({ me, advanced, open: setView, follows, setFollows, receivedList, reportFilters: setActive }),
    [me, advanced, follows, receivedList],
  );

  const go = () => {
    const p = toPubkeyHex(search);
    if (!p) return setSearchError(true);
    setSearch("");
    setSearchError(false);
    setView({ type: "profile", pubkey: p });
  };

  const onMine = view.type === "profile" && view.pubkey === me;
  return (
    <Ctx.Provider value={ctx}>
      <div className={`chirp-shell ${advanced ? "is-advanced" : ""}`}>
        <nav className="chirp-nav">
          <div className="chirp-brand">
            <ChirpIcon /> Chirp
          </div>
          <NavItem icon={<Icon.home />} on={view.type === "home"} onClick={() => setView({ type: "home" })}>
            Home
          </NavItem>
          <NavItem icon={<GlobeIcon />} on={view.type === "global"} onClick={() => setView({ type: "global" })}>
            Global
          </NavItem>
          <NavItem icon={<Icon.user />} on={onMine} onClick={() => setView({ type: "profile", pubkey: me })}>
            Profile
          </NavItem>
          <NavItem icon={<GearIcon />} on={view.type === "settings"} onClick={() => setView({ type: "settings" })}>
            Settings
          </NavItem>
          <span className="kit-grow" />
          <Me pubkey={me} onClick={() => setView({ type: "profile", pubkey: me })} />
        </nav>
        <div className="chirp-right">
          <div className="chirp-top">
            <div className={`chirp-search ${searchError ? "is-error" : ""}`}>
              <Icon.search />
              <Input
                mono
                placeholder="Open a profile: npub1…, nprofile1… or hex"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSearchError(false);
                }}
                onKeyDown={(e) => e.key === "Enter" && go()}
              />
            </div>
            {searchError && <span className="chirp-bad">That's not a public key</span>}
            <span className="kit-grow" />
            <RelayDots />
            <AdvancedToggle client={CLIENT} on={advanced} onChange={setAdvanced} />
          </div>
          <main className="chirp-main" key={view.type === "profile" ? view.pubkey : view.type}>
            <div className="chirp-column">
              {view.type === "home" && <HomeView />}
              {view.type === "global" && <GlobalView />}
              {view.type === "profile" && <ProfileView key={view.pubkey} pubkey={view.pubkey} />}
              {view.type === "settings" && <SettingsView />}
            </div>
          </main>
          {advanced && <Drawer active={active} />}
        </div>
      </div>
    </Ctx.Provider>
  );
}

function NavItem({ icon, on, onClick, children }: { icon: ReactNode; on: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button type="button" className={`chirp-navitem ${on ? "is-on" : ""}`} onClick={onClick}>
      {icon}
      <span>{children}</span>
    </button>
  );
}

function Me({ pubkey, onClick }: { pubkey: string; onClick(): void }) {
  const name = useName(pubkey);
  return (
    <button type="button" className="chirp-me" onClick={onClick} title="Your profile">
      <Avatar pubkey={pubkey} size={32} />
      <span>{name}</span>
    </button>
  );
}

/** One dot per read relay: green open, amber connecting, red failed. */
function RelayDots() {
  const relays = useMyRelays().filter((r) => r.read);
  const status = useRelayLog((s) => s.status);
  const open = relays.filter((r) => status[r.url] === "open").length;
  return (
    <span className="chirp-relaydots" title={relays.map((r) => `${r.url}: ${status[r.url] ?? "not used yet"}`).join("\n")}>
      {relays.map((r) => (
        <i key={r.url} className={`is-${status[r.url] ?? "idle"}`} />
      ))}
      <span>
        {open}/{relays.length} relays
      </span>
    </span>
  );
}

/** Advanced mode: what this view asks relays for, and every frame Chirp sends and receives. */
function Drawer({ active }: { active: ActiveFilters | null }) {
  return (
    <section className="chirp-drawer">
      <div className="chirp-drawer-pane">
        <header>
          <strong>Filters</strong>
          <span className="chirp-faint">{active ? active.label : "This view isn't asking for anything right now."}</span>
        </header>
        {active && (
          <>
            <p className="chirp-faint">
              Sent as <code>["REQ", "{active.subId ?? "…"}", …filters]</code>. The relay answers with every stored event that matches, then EOSE, then
              new ones live.
            </p>
            <Json value={active.filters} />
          </>
        )}
      </div>
      <div className="chirp-drawer-pane is-frames">
        <header>
          <strong>Relay messages</strong>
          <span className="chirp-faint">→ sent, ← received. Click one to see it in full.</span>
        </header>
        <FrameLog client={CLIENT} height={190} />
      </div>
    </section>
  );
}
