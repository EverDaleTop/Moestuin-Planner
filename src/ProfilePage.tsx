import { useEffect, useRef, useState } from "react";
import type { User } from "./types";
import type { Theme } from "./useTheme";
import { UserMenu } from "./UserMenu";
import { Navbar } from "./Navbar";
import { LogoMark } from "./Logo";
import { LegalFooter } from "./LegalPage";
import { PageLand } from "./PageLand";
import { ConfirmModal } from "./ConfirmModal";
import { api } from "./api";
import { trackEvent } from "./analytics";

interface Props {
  user: User;
  /** eigen en gedeelde tuinen samen; null zolang de lijst nog laadt */
  gardenCount: number | null;
  theme: Theme;
  onToggleTheme: () => void;
  onBack: () => void;
  onLogout: () => void;
  /** account is weg op de server: lokaal alles opruimen */
  onAccountDeleted: () => void;
  onOpenProfile: () => void;
  onProfileUpdated: (user: User) => void;
}

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  autoFocus?: boolean;
}

/** Wachtwoordveld met label en een knop om de invoer te tonen. */
function PasswordField({ id, label, value, onChange, autoComplete, autoFocus }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="pf-field">
      <label className="pf-label" htmlFor={id}>
        {label}
      </label>
      <span className="auth-input-ic has-toggle">
        <i className="fa-solid fa-lock" aria-hidden="true" />
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          data-autofocus={autoFocus || undefined}
        />
        <button
          type="button"
          className="auth-pass-toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Wachtwoord verbergen" : "Wachtwoord tonen"}
          aria-pressed={visible}
        >
          <i className={`fa-solid ${visible ? "fa-eye-slash" : "fa-eye"}`} aria-hidden="true" />
        </button>
      </span>
    </div>
  );
}

/** Melding onder een formulier: wat er misging, of dat het gelukt is. */
function FormMessage({ error, ok }: { error: string | null; ok: string | null }) {
  if (error) return <p className="pf-msg is-error" role="alert">{error}</p>;
  if (ok) {
    return (
      <p className="pf-msg" role="status">
        <i className="fa-solid fa-circle-check" aria-hidden="true" /> {ok}
      </p>
    );
  }
  return null;
}

export function ProfilePage({ user, gardenCount, theme, onToggleTheme, onBack, onLogout, onAccountDeleted, onOpenProfile, onProfileUpdated }: Props) {
  const [name, setName] = useState(user.username);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  // Na een succesvolle hernoeming komt de nieuwe naam via props binnen:
  // neem die over, behalve terwijl je er zelf in typt.
  useEffect(() => {
    if (document.activeElement !== nameInputRef.current) setName(user.username);
  }, [user.username]);
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameOk, setNameOk] = useState(false);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passBusy, setPassBusy] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);
  const [passOk, setPassOk] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState("");

  const memberSince = new Date(user.createdAt).toLocaleDateString("nl-NL", {
    month: "short",
    year: "numeric",
  });

  const saveName = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === user.username || nameBusy) return;
    setNameBusy(true);
    setNameError(null);
    setNameOk(false);
    try {
      const res = await api.updateUsername(trimmed);
      onProfileUpdated(res.user);
      setNameOk(true);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : "Naam wijzigen mislukt.");
    } finally {
      setNameBusy(false);
    }
  };

  const savePassword = async () => {
    if (passBusy) return;
    if (next !== confirm) {
      setPassError("Nieuwe wachtwoorden komen niet overeen.");
      return;
    }
    if (next.length < 4) {
      setPassError("Nieuw wachtwoord moet minimaal 4 tekens zijn.");
      return;
    }
    setPassBusy(true);
    setPassError(null);
    setPassOk(false);
    try {
      await api.updatePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setPassOk(true);
    } catch (err) {
      setPassError(err instanceof Error ? err.message : "Wachtwoord wijzigen mislukt.");
    } finally {
      setPassBusy(false);
    }
  };

  const deleteAccount = async () => {
    if (deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.deleteAccount(user.hasPassword === false ? undefined : deletePassword);
      trackEvent("Account", "Verwijderd");
      onAccountDeleted();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Account verwijderen mislukt.");
      setDeleteOpen(false);
      setDeleteBusy(false);
    }
  };

  const canSavePassword = !passBusy && !!current && !!confirm && next.length >= 4;
  /** Typen in een wachtwoordveld haalt de vorige melding weg. */
  const editPassword = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPassError(null);
    setPassOk(false);
  };

  const deleteCard = (
    <section className="gs-card pf-delete">
      <h2>Account verwijderen</h2>
      <p className="gs-intro">
        Je account en alle tuinen waarvan jij eigenaar bent worden definitief verwijderd.
      </p>
      <button
        type="button"
        className="gs-danger-btn"
        onClick={() => {
          setDeletePassword("");
          setDeleteError(null);
          setDeleteOpen(true);
        }}
      >
        Account verwijderen
      </button>
      <FormMessage error={deleteError} ok={null} />
    </section>
  );

  return (
    <div className="ge-wrap pf-shell">
      <Navbar
        className="navbar-profile"
        brand={
          <div className="ge-brand">
            <button
              className="ge-back"
              onClick={onBack}
              title="Terug naar tuinen"
              aria-label="Terug naar tuinen"
            >
              <i className="fa-solid fa-arrow-left" aria-hidden="true" />
            </button>
            <LogoMark className="gl-mark" />
            <span className="ge-brand-title">oogstplan</span>
          </div>
        }
        actions={
          <>
            <UserMenu username={user.username} theme={theme} onToggleTheme={onToggleTheme} onLogout={onLogout} onOpenProfile={onOpenProfile} />
          </>
        }
      />
      <div className="pf-page">
        <div className="pf-content">
          <div className="oogst-head">
            <div>
              <h1 className="oogst-title">Profiel</h1>
              <p className="oogst-sub">Je naam, je wachtwoord en je account.</p>
            </div>
            <button type="button" className="oogst-add" onClick={onLogout}>
              Uitloggen
            </button>
          </div>

          <div className="oogst-stats pf-stats">
            <div className="oogst-stat oogst-stat-hero">
              <div className="oogst-stat-label">Tuinier</div>
              <div className="oogst-stat-value">{user.username}</div>
            </div>
            <div className="oogst-stat">
              <div className="oogst-stat-label">Tuinen</div>
              <div className="oogst-stat-value">{gardenCount ?? "–"}</div>
            </div>
            <div className="oogst-stat">
              <div className="oogst-stat-label">Lid sinds</div>
              <div className="oogst-stat-value">{memberSince}</div>
            </div>
          </div>

          <div className="gs-grid pf-grid">
            <div className="gs-col">
              <form
                className="gs-card pf-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveName();
                }}
              >
                <h2>Naam</h2>
                <p className="gs-intro" id="pf-name-hint">
                  Zo zien je medetuiniers je. Letters, cijfers, _ - en . (minimaal 2 tekens)
                </p>
                <div className="gs-field-row">
                  <span className="auth-input-ic">
                    <i className="fa-solid fa-user" aria-hidden="true" />
                    <input
                      id="pf-name"
                      ref={nameInputRef}
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        setNameOk(false);
                        setNameError(null);
                      }}
                      placeholder="Kies een naam"
                      aria-label="Naam"
                      aria-describedby="pf-name-hint"
                      maxLength={40}
                      autoComplete="username"
                    />
                  </span>
                  <button
                    type="submit"
                    className="gs-btn"
                    disabled={nameBusy || !name.trim() || name.trim() === user.username}
                  >
                    {nameBusy ? "Opslaan…" : "Opslaan"}
                  </button>
                </div>
                <FormMessage error={nameError} ok={nameOk ? "Je naam is opgeslagen." : null} />
              </form>

              {user.hasPassword !== false && deleteCard}
            </div>

            <div className="gs-col">
              {user.hasPassword === false ? (
                deleteCard
              ) : (
                <form
                  className="gs-card pf-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (canSavePassword) void savePassword();
                  }}
                >
                  <h2>Wachtwoord</h2>
                  <PasswordField
                    id="pf-current"
                    label="Huidig wachtwoord"
                    value={current}
                    onChange={editPassword(setCurrent)}
                    autoComplete="current-password"
                  />
                  <PasswordField
                    id="pf-next"
                    label="Nieuw wachtwoord (minimaal 4 tekens)"
                    value={next}
                    onChange={editPassword(setNext)}
                    autoComplete="new-password"
                  />
                  <PasswordField
                    id="pf-confirm"
                    label="Herhaal nieuw wachtwoord"
                    value={confirm}
                    onChange={editPassword(setConfirm)}
                    autoComplete="new-password"
                  />
                  <button type="submit" className="gs-btn" disabled={!canSavePassword}>
                    {passBusy ? "Opslaan…" : "Wachtwoord wijzigen"}
                  </button>
                  <FormMessage error={passError} ok={passOk ? "Je wachtwoord is gewijzigd." : null} />
                </form>
              )}
            </div>
          </div>
        </div>

        <ConfirmModal
          open={deleteOpen}
          title="Account verwijderen?"
          message={
            <>
              Weet je zeker dat je <strong>{user.username}</strong> definitief wilt
              verwijderen? Je account en je eigen tuinen verdwijnen. Dit kan niet
              ongedaan worden gemaakt.
            </>
          }
          confirmLabel="Ja, verwijderen"
          busy={deleteBusy}
          confirmDisabled={user.hasPassword !== false && !deletePassword}
          onCancel={() => !deleteBusy && setDeleteOpen(false)}
          onConfirm={() => void deleteAccount()}
        >
          {user.hasPassword !== false && (
            <div className="pf-confirm-field">
              <PasswordField
                id="pf-delete"
                label="Bevestig met je wachtwoord"
                value={deletePassword}
                onChange={setDeletePassword}
                autoComplete="current-password"
                autoFocus
              />
            </div>
          )}
        </ConfirmModal>
        <PageLand>
          <LegalFooter />
        </PageLand>
      </div>
    </div>
  );
}
