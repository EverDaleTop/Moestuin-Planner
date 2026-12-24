import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAnchoredPopover } from "./useAnchoredPopover";
import type { Theme } from "./useTheme";
import { hasUnseenUpdates, UPDATES_SEEN_EVENT } from "./changelog";

interface Props {
  username: string;
  theme: Theme;
  onToggleTheme: () => void;
  onLogout: () => void;
  onOpenProfile: () => void;
}

/** Kort respijt na wegbewegen, zodat je van de knop naar het menu kunt. */
const HOVER_CLOSE_MS = 80;
/** Gelijk aan de sluitanimatie van .gl-menu in App.css. */
const CLOSE_MS = 120;

/**
 * Gebruikersmenu (avatar-chip + dropdown met profiel, thema en uitloggen). Eén component dat op
 * elke pagina exact dezelfde markup rendert, zodat het menu er overal
 * hetzelfde uitziet en zich hetzelfde gedraagt.
 */
export function UserMenu({ username, theme, onToggleTheme, onLogout, onOpenProfile }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuClosing, setMenuClosing] = useState(false);
  const [unseen, setUnseen] = useState(hasUnseenUpdates);
  const closeTimer = useRef<number | null>(null);
  const hoverCloseTimer = useRef<number | null>(null);
  // Ook dit menu zweeft buiten de kopbalk: daar zit het dicht tegen de
  // rechterrand en de kopbalk heeft een backdrop-filter (die maakt
  // position: fixed viewport-relatief onmogelijk).
  const anchor = useAnchoredPopover(menuOpen, "right", 8);
  const initial = (username.trim()[0] ?? "?").toUpperCase();

  // Vloeiend sluiten: eerst de sluit-animatie, dan pas unmounten.
  const requestCloseMenu = useCallback(() => {
    if (!menuOpen || menuClosing) return;
    setMenuClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setMenuOpen(false);
      setMenuClosing(false);
      closeTimer.current = null;
    }, CLOSE_MS);
  }, [menuOpen, menuClosing]);

  const cancelClose = useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    if (hoverCloseTimer.current !== null) {
      window.clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = null;
    }
    setMenuClosing(false);
  }, []);

  const openMenu = useCallback(() => {
    cancelClose();
    setMenuOpen(true);
  }, [cancelClose]);

  // Hover opent (desktop); even wegbewegen sluit pas na een korte
  // respijt, zodat je het menu nog kunt bereiken.
  const scheduleHoverClose = useCallback(() => {
    if (hoverCloseTimer.current !== null) return;
    hoverCloseTimer.current = window.setTimeout(() => {
      hoverCloseTimer.current = null;
      requestCloseMenu();
    }, HOVER_CLOSE_MS);
  }, [requestCloseMenu]);

  const toggleMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Met de muis is het menu al open door hover; dan verandert klikken niets.
    const byMouse = (e.nativeEvent as PointerEvent).pointerType === "mouse";
    if (menuOpen && !menuClosing && !byMouse) requestCloseMenu();
    else openMenu();
  };

  // Een keuze sluit direct: anders staat het menu nog in beeld tijdens de paginawissel.
  const closeNow = () => {
    cancelClose();
    setMenuOpen(false);
  };

  // Stipje weg zodra de updates gelezen zijn, ook als dat in een ander tabblad was.
  useEffect(() => {
    const sync = () => setUnseen(hasUnseenUpdates());
    window.addEventListener("storage", sync);
    window.addEventListener(UPDATES_SEEN_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(UPDATES_SEEN_EVENT, sync);
    };
  }, []);

  // Sluit het gebruikersmenu bij klikken elders of Escape. Het menu zelf zweeft
  // buiten de knop (portal), dus tel het mee anders sluit het al bij het
  // aanzetten van je vinger en werkt "Uitloggen" niet.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e?: Event) => {
      const t = e?.target as Node | undefined;
      if (t && anchor.popRef.current?.contains(t)) return;
      requestCloseMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestCloseMenu();
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen, requestCloseMenu]);

  useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      if (hoverCloseTimer.current !== null) window.clearTimeout(hoverCloseTimer.current);
    },
    []
  );

  return (
    <div
      className="user-menu"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") openMenu();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") scheduleHoverClose();
      }}
    >
      <button
        ref={anchor.triggerRef as never}
        className="gl-user-chip"
        onClick={toggleMenu}
        aria-haspopup="menu"
        aria-expanded={menuOpen && !menuClosing}
        title={username}
      >
        <span className="gl-user-avatar" aria-hidden="true">
          {initial}
        </span>
        {unseen && (
          <span className="gl-user-dot" role="img" aria-label="Er is een nieuwe update" />
        )}
      </button>
      {menuOpen &&
        createPortal(
          <div
            ref={anchor.popRef as never}
            className={`gl-menu${anchor.pos?.ready && !menuClosing ? " is-open" : ""}`}
            role="menu"
            aria-label="Accountmenu"
            style={{
              top: anchor.pos?.top ?? -9999,
              left: anchor.pos?.left ?? -9999,
              visibility: anchor.pos?.ready ? "visible" : "hidden",
            }}
          >
            <button
              className="gl-menu-head"
              role="menuitem"
              onClick={() => {
                closeNow();
                onOpenProfile();
              }}
              title="Open je profiel"
              aria-label={`Open profiel van ${username}`}
            >
              <span className="gl-avatar" aria-hidden="true">
                {initial}
              </span>
              <div className="gl-menu-head-text">
                <div className="gl-menu-name">{username}</div>
                <div className="gl-menu-sub">Bekijk profiel</div>
              </div>
              <i className="fa-solid fa-chevron-right gl-menu-head-go" aria-hidden="true" />
            </button>
            <div className="gl-menu-sep" aria-hidden="true" />
            <button
              className="gl-menu-item"
              role="menuitemcheckbox"
              aria-checked={theme === "dark"}
              onClick={onToggleTheme}
            >
              <i className="fa-solid fa-circle-half-stroke" aria-hidden="true" />
              <span className="gl-menu-label">Donkere modus</span>
              <span className="theme-switch-track" aria-hidden="true">
                <span className="theme-switch-knob">
                  <i className={`fa-solid ${theme === "dark" ? "fa-moon" : "fa-sun"}`} />
                </span>
              </span>
            </button>
            <a
              className="gl-menu-item"
              role="menuitem"
              href="/updates"
              onClick={closeNow}
            >
              <i className="fa-solid fa-seedling" aria-hidden="true" />
              <span className="gl-menu-label">Wat is er nieuw</span>
              {unseen && <span className="gl-menu-new">Nieuw</span>}
            </a>
            <button
              className="gl-menu-item gl-menu-danger"
              role="menuitem"
              onClick={() => {
                closeNow();
                onLogout();
              }}
            >
              <i className="fa-solid fa-right-from-bracket" aria-hidden="true" />
              <span className="gl-menu-label">Uitloggen</span>
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
