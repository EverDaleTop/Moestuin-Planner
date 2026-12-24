import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GaasPin, Garden, GardenElement, User } from "./types";
import type { Theme } from "./useTheme";
import { SidebarThemeRow } from "./ThemeToggle";
import { ConfirmModal } from "./ConfirmModal";
import { UserMenu } from "./UserMenu";
import { LogoMark } from "./Logo";
import { Navbar } from "./Navbar";
import { LegalFooter } from "./LegalPage";
import { PageLand } from "./PageLand";
import { ShareModal } from "./ShareModal";
import { useCollapseForm } from "./useCollapseForm";
import { api, inviteUrl } from "./api";
import { trackEvent } from "./analytics";
import { PX_PER_M } from "./storage";

interface Props {
  gardens: Garden[];
  user: User;
  userNames: Record<string, string>;
  theme: Theme;
  onToggleTheme: () => void;
  onOpen: (id: string) => void;
  onAdd: (name: string) => void;
  onDelete: (id: string) => void;
  onUnshare: (gardenId: string, userId: string) => Promise<void>;
  onGardenUpdated: (garden: Garden) => void;
  onLogout: () => void;
  onOpenProfile: () => void;
  loading?: boolean;
}

const CARD_ICONS = [
  "fa-carrot",
  "fa-leaf",
  "fa-seedling",
  "fa-apple-whole",
  "fa-wheat-awn",
  "fa-clover",
];

function cardIcon(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return CARD_ICONS[h % CARD_ICONS.length];
}

function gardenStats(g: Garden): { beds: number; plants: number } {
  let plants = 0;
  for (const e of g.elements) plants += e.crops.length;
  const beds = g.elements.filter((e) => e.type === "bed" || e.type === "veld").length;
  return { beds, plants };
}

export function GardenList({
  gardens,
  user,
  userNames,
  theme,
  onToggleTheme,
  onOpen,
  onAdd,
  onDelete,
  onUnshare,
  onGardenUpdated,
  onLogout,
  onOpenProfile,
  loading = false,
}: Props) {
  const [name, setName] = useState("");
  const [query] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [pendingUnshare, setPendingUnshare] = useState<string | null>(null);
  const [shareFor, setShareFor] = useState<Garden | null>(null);
  const shareSheet = useCollapseForm();
  const navToggleRef = useRef<HTMLButtonElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const firstName = user.username.split(" ")[0] || user.username;
  const initial = (user.username.trim()[0] ?? "?").toUpperCase();

  // De tuinenlijst heeft een eigen scrollcontainer; de pagina zelf mag nooit
  // scrollen (ook niet door navbar-marges of een uitstekende footer).
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtml = html.style.overflow;
    const prevBody = body.style.overflow;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = prevHtml;
      body.style.overflow = prevBody;
    };
  }, []);

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setName("");
  };

  const openShare = (g: Garden) => {
    setCopied(false);
    setShareError(null);
    setShareFor(g);
    shareSheet.openForm();
  };

  const closeShare = () => {
    shareSheet.closeForm();
  };

  // Pas opruimen als de sluit-animatie klaar is.
  useEffect(() => {
    if (shareSheet.mounted) return;
    setShareFor(null);
    setCopied(false);
    setShareError(null);
  }, [shareSheet.mounted]);

  // Zodra de sidebar dichtgaat, haal focus van de hamburgerknop af,
  // zodat die niet geselecteerd blijft staan tot de volgende tik elders.
  const wasMenuOpen = useRef(false);
  useEffect(() => {
    if (wasMenuOpen.current && !menuOpen) navToggleRef.current?.blur();
    wasMenuOpen.current = menuOpen;
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [menuOpen]);

  const copyLink = async () => {
    if (!shareFor) return;
    try {
      await navigator.clipboard.writeText(inviteUrl(shareFor));
      trackEvent("Samenwerken", "Link gekopieerd");
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setShareError("Kopiëren lukte niet. Selecteer de link en kopieer hem handmatig.");
    }
  };

  const regenerate = async () => {
    if (!shareFor) return;
    setShareError(null);
    try {
      const updated = await api.regenerateInvite(shareFor.id);
      setShareFor(updated);
      onGardenUpdated(updated);
      setCopied(false);
    } catch (err: any) {
      setShareError(err.message ?? "Nieuwe link maken lukte niet.");
    }
  };

  const removeMember = async (userId: string) => {
    if (!shareFor) return;
    setShareError(null);
    try {
      await onUnshare(shareFor.id, userId);
      const updated = {
        ...shareFor,
        sharedWith: shareFor.sharedWith.filter((uid) => uid !== userId),
      };
      setShareFor(updated);
    } catch {
      setShareError("Toegang intrekken lukte niet.");
    }
  };

  const isOwner = useCallback((g: Garden) => g.ownerId === user.id, [user.id]);

  const visible = useMemo(() => {
    const s = query.trim().toLowerCase();
    if (!s) return gardens;
    return gardens.filter((g) => g.name.toLowerCase().includes(s));
  }, [gardens, query]);

  const myGardens = useMemo(
    () => visible.filter((g) => isOwner(g)).sort((a, b) => b.createdAt - a.createdAt),
    [visible, isOwner]
  );
  const sharedGardens = useMemo(
    () => visible.filter((g) => !isOwner(g)).sort((a, b) => b.createdAt - a.createdAt),
    [visible, isOwner]
  );
  const confirmGarden = confirmId ? (gardens.find((g) => g.id === confirmId) ?? null) : null;

  return (
    <div className="gl-shell">
      <Navbar
        className="navbar-list"
        brand={
          <div className="gl-brand">
            <LogoMark className="gl-mark" />
            <h1>oogstplan</h1>
          </div>
        }
        actions={
          <>
            <div className="gl-account">
              <UserMenu username={user.username} theme={theme} onToggleTheme={onToggleTheme} onLogout={onLogout} onOpenProfile={onOpenProfile} />
            </div>
            <button
              ref={navToggleRef}
              className="ge-nav-toggle"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Menu openen"
              aria-expanded={menuOpen}
            >
              <i className="fa-solid fa-bars ge-nav-icon ge-nav-icon-bars" aria-hidden="true" />
              <i className="fa-solid fa-xmark ge-nav-icon ge-nav-icon-close" aria-hidden="true" />
            </button>
          </>
        }
      />
      <div className={`ge-side-backdrop${menuOpen ? " open" : ""}`} onClick={() => setMenuOpen(false)} />
      <aside className={`ge-sidebar${menuOpen ? " open" : ""}`} aria-label="Menu">
        <div className="ge-side-head">
          <span className="ge-side-title">
            <i className="fa-solid fa-seedling" aria-hidden="true" /> Menu
          </span>
        </div>
        <nav className="ge-side-nav">
          <button
            className="ge-side-item"
            onClick={() => {
              setMenuOpen(false);
              onOpenProfile();
            }}
          >
            <span className="gl-avatar" aria-hidden="true">
              {initial}
            </span>
            <span className="ge-side-label">{user.username}</span>
          </button>
          <button
            className="ge-side-item"
            onClick={() => {
              setMenuOpen(false);
              onLogout();
            }}
          >
            <i className="fa-solid fa-right-from-bracket" aria-hidden="true" />
            <span className="ge-side-label">Uitloggen</span>
          </button>
          <SidebarThemeRow theme={theme} onToggle={onToggleTheme} />
        </nav>
      </aside>
      <div className="gl-wrap" aria-busy={loading || undefined}>
        <div className="gl-content">
        <section className="gl-hero">
          <div className="gl-hero-text">
            <h2 className="oogst-title">
              Hoi {firstName} <i className="fa-solid fa-seedling gl-wave" aria-hidden="true" />
            </h2>
            <p>Kies een tuintje om verder te gaan, of begin een nieuwe.</p>
          </div>
          <form
            className="gl-hero-create"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <input
              className="gl-hero-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Naam voor een nieuwe tuin…"
              aria-label="Naam van de nieuwe tuin"
            />
            <button type="submit" className="btn-primary gl-hero-btn" disabled={!name.trim()}>
              <i className="fa-solid fa-plus" aria-hidden="true" /> Nieuwe tuin
            </button>
          </form>
        </section>

        {loading && gardens.length === 0 && (
          <p className="gl-loading" role="status">Tuinen laden…</p>
        )}

        {!loading && gardens.length === 0 && (
          <div className="gl-empty">
            <span className="gl-empty-blob" aria-hidden="true">
              <i className="fa-solid fa-sprout" />
            </span>
            <h3>Nog geen tuintjes</h3>
            <p>
              Geef hierboven je eerste tuin een naam en druk op Nieuwe tuin. Of vraag
              iemand om een uitnodigingslink.
            </p>
          </div>
        )}

        {gardens.length > 0 && visible.length === 0 && (
          <div className="gl-empty">
            <span className="gl-empty-blob" aria-hidden="true">
              <i className="fa-solid fa-magnifying-glass" />
            </span>
            <h3>Niks gevonden</h3>
            <p>Geen tuinen gevonden voor “{query.trim()}”.</p>
          </div>
        )}

        {myGardens.length > 0 && (
          <section>
            <div className="gl-section">
              <h2>Mijn tuinen</h2>
              <span className="gl-count">
                {myGardens.length} {myGardens.length === 1 ? "tuin" : "tuinen"}
              </span>
            </div>
            <div className="gl-grid">
              {myGardens.map((g) => (
                <GardenCard
                  key={g.id}
                  garden={g}
                  owner
                  ownerName=""
                  setConfirmId={setConfirmId}
                  onOpen={onOpen}
                  onShare={openShare}
                />
              ))}
            </div>
          </section>
        )}

        {sharedGardens.length > 0 && (
          <section>
            <div className="gl-section">
              <h2>Gedeeld met mij</h2>
              <span className="gl-count">
                {sharedGardens.length} {sharedGardens.length === 1 ? "tuin" : "tuinen"}
              </span>
            </div>
            <div className="gl-grid">
              {sharedGardens.map((g) => (
                <GardenCard
                  key={g.id}
                  garden={g}
                  owner={false}
                  ownerName={userNames[g.ownerId] ?? "iemand"}
                  setConfirmId={setConfirmId}
                  onOpen={onOpen}
                  onShare={openShare}
                />
              ))}
            </div>
          </section>
        )}

        {shareFor && (
          <ShareModal
            mounted={shareSheet.mounted}
            open={shareSheet.open}
            garden={shareFor}
            copied={copied}
            error={shareError}
            userNames={userNames}
            onCopy={() => void copyLink()}
            onRegenerate={() => void regenerate()}
            onRemoveMember={setPendingUnshare}
            onClose={closeShare}
          />
        )}
        </div>
        <PageLand>
          <LegalFooter />
        </PageLand>
      </div>
      <ConfirmModal
        open={confirmGarden !== null}
        title="Tuin verwijderen?"
        message={
          confirmGarden ? (
            <>
              Weet je zeker dat je <strong>{confirmGarden.name}</strong> definitief wilt verwijderen? Dit
              kan niet ongedaan worden gemaakt.
            </>
          ) : (
            ""
          )
        }
        onCancel={() => setConfirmId(null)}
        onConfirm={() => {
          if (confirmGarden) onDelete(confirmGarden.id);
          setConfirmId(null);
        }}
      />
      <ConfirmModal
        open={pendingUnshare !== null}
        title="Toegang intrekken?"
        message={
          <>
            Weet je zeker dat je <strong>{pendingUnshare ? (userNames[pendingUnshare] ?? "…") : "…"}</strong>{" "}
            de toegang tot <strong>{shareFor?.name ?? "deze tuin"}</strong> wilt intrekken?
          </>
        }
        confirmLabel="Ja, intrekken"
        onCancel={() => setPendingUnshare(null)}
        onConfirm={() => {
          const uid = pendingUnshare;
          setPendingUnshare(null);
          if (uid) void removeMember(uid);
        }}
      />
    </div>
  );
}

/** Mini-plattegrond van de tuin, in dezelfde kleuren en tekenvolgorde als de
 *  editor (zie draw() in gpu/GpuCanvas.tsx), maar zonder planticoontjes. */
function GardenPreview({ garden }: { garden: Garden }) {
  const { elements } = garden;
  const boxOf = (e: GardenElement) => ({
    x: e.x,
    y: e.y,
    width: e.widthM * PX_PER_M,
    height: e.heightM * PX_PER_M,
  });
  // Gaas dat aan een paal vastzit volgt het midden van die paal.
  const pinPoint = (pin: GaasPin) => {
    const pole = pin.poleId ? elements.find((e) => e.id === pin.poleId) : undefined;
    if (!pole) return { x: pin.x, y: pin.y };
    const r = boxOf(pole);
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };

  const shapes = elements.filter((e) => e.object !== "gaas" && e.widthM > 0 && e.heightM > 0);
  const nets = elements.flatMap((e) =>
    e.object === "gaas" && e.gaas
      ? [{ e, a: pinPoint(e.gaas.a), b: pinPoint(e.gaas.b), width: (e.widthM || 0.1) * PX_PER_M }]
      : []
  );
  if (shapes.length === 0 && nets.length === 0) {
    return (
      <span className="gl-map-empty" aria-hidden="true">
        <i className={`fa-solid ${cardIcon(garden.id)}`} />
      </span>
    );
  }

  const corners = [
    ...shapes.map(boxOf).flatMap((r) => [
      { x: r.x, y: r.y },
      { x: r.x + r.width, y: r.y + r.height },
    ]),
    ...nets.flatMap((n) => [n.a, n.b]),
  ];
  const minX = Math.min(...corners.map((c) => c.x));
  const minY = Math.min(...corners.map((c) => c.y));
  // Minstens een meter: een viewBox zonder breedte of hoogte tekent niets.
  const w = Math.max(PX_PER_M, Math.max(...corners.map((c) => c.x)) - minX);
  const h = Math.max(PX_PER_M, Math.max(...corners.map((c) => c.y)) - minY);

  const cropColor = new Map((garden.cropCatalog ?? []).map((c) => [c.id, c.color]));

  return (
    <svg className="gl-map" viewBox={`${minX} ${minY} ${w} ${h}`} aria-hidden="true">
      {shapes
        .filter((e) => e.type === "bed" || e.type === "path")
        .map((e) => (
          <rect key={e.id} {...boxOf(e)} fill={e.color} />
        ))}
      {shapes
        .filter((e) => e.type === "veld")
        .map((e) => (
          <rect key={e.id} className="gl-map-veld" {...boxOf(e)} fill={e.color} stroke={e.color} />
        ))}
      {shapes
        .filter((e) => e.type === "bed")
        .flatMap((e) =>
          e.crops.map((a) => {
            const area = a.area ?? { x: 0, y: 0, w: e.widthM, h: e.heightM };
            return (
              <rect
                key={a.instanceId}
                className="gl-map-crop"
                x={e.x + area.x * PX_PER_M}
                y={e.y + area.y * PX_PER_M}
                width={area.w * PX_PER_M}
                height={area.h * PX_PER_M}
                fill={cropColor.get(a.cropId) ?? "#9aa0a6"}
              />
            );
          })
        )}
      {shapes
        .filter((e) => e.type === "object")
        .map((e) => {
          const r = boxOf(e);
          return (
            <rect
              key={e.id}
              className="gl-map-object"
              {...r}
              rx={e.shape === "circle" ? r.width / 2 : 7}
              fill={e.color}
            />
          );
        })}
      {nets.map(({ e, a, b, width }) => (
        <g key={e.id} className="gl-map-gaas" stroke={e.color}>
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={width} />
          {/* tweede lijn met vaste schermdikte: blijft ook uitgezoomd zichtbaar */}
          <line className="gl-map-gaas-core" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
        </g>
      ))}
    </svg>
  );
}

function GardenCard({
  garden: g,
  owner,
  ownerName,
  setConfirmId,
  onOpen,
  onShare,
}: {
  garden: Garden;
  owner: boolean;
  ownerName: string;
  setConfirmId: (id: string | null) => void;
  onOpen: (id: string) => void;
  onShare: (g: Garden) => void;
}) {
  const { beds, plants } = gardenStats(g);
  const bits: string[] = [];
  if (beds > 0) bits.push(`${beds} ${beds === 1 ? "bed" : "bedden"}`);
  if (plants > 0) bits.push(`${plants} ${plants === 1 ? "plantje" : "plantjes"}`);
  const base = bits.length > 0 ? bits.join(" · ") : "Nog leeg";
  const sharedCount = g.sharedWith.length;

  return (
    <article
      className="gl-card"
      onClick={() => onOpen(g.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(g.id);
        }
      }}
      tabIndex={0}
      role="button"
      aria-label={`Open tuin ${g.name}`}
    >
      <div className="gl-card-map">
        <GardenPreview garden={g} />
        {!owner && (
          <span className="gl-pill">
            <i className="fa-solid fa-user-group" aria-hidden="true" /> Van {ownerName}
          </span>
        )}
        {owner && sharedCount > 0 && (
          <span className="gl-pill" title={`Gedeeld met ${sharedCount}`}>
            <i className="fa-solid fa-user-group" aria-hidden="true" /> {sharedCount}
          </span>
        )}
      </div>
      <div className="gl-card-body">
        <div className="gl-card-title">{g.name}</div>
        <div className="gl-card-meta">{base}</div>
      </div>
      <div className="gl-card-foot">
        <span className="gl-card-open">
          Open <i className="fa-solid fa-arrow-right" aria-hidden="true" />
        </span>
        <div className="gl-card-actions" onClick={(e) => e.stopPropagation()}>
          {owner && (
            <button
              className="gl-icon-btn"
              onClick={() => onShare(g)}
              title="Tuin delen"
              aria-label={`Tuin delen: ${g.name}`}
            >
              <i className="fa-solid fa-user-plus" />
            </button>
          )}
          {owner && (
            <button
              className="gl-icon-btn gl-icon-btn-danger"
              onClick={() => setConfirmId(g.id)}
              title="Tuin verwijderen"
              aria-label={`Tuin verwijderen: ${g.name}`}
            >
              <i className="fa-solid fa-trash" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
