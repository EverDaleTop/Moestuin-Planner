import { useEffect, useState } from "react";
import type { Garden } from "./types";
import { api } from "./api";
import type { Theme } from "./useTheme";
import { AuthScene } from "./AuthScene";
import { LegalFooter } from "./LegalPage";
import { LogoMark } from "./Logo";
import { Navbar } from "./Navbar";
import { ThemeToggle } from "./ThemeToggle";

interface Props {
  gardenId: string;
  token: string;
  theme: Theme;
  onToggleTheme: () => void;
  onJoined: (garden: Garden) => void;
  onCancel: () => void;
}

export function InviteScreen({ gardenId, token, theme, onToggleTheme, onJoined, onCancel }: Props) {
  const [info, setInfo] = useState<{ name: string; ownerName: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .getInvite(gardenId, token)
      .then((res) => {
        if (!cancelled) setInfo(res.garden);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message ?? "Uitnodiging ophalen mislukt.");
      });
    return () => {
      cancelled = true;
    };
  }, [gardenId, token]);

  const join = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const garden = await api.joinGarden(gardenId, token);
      onJoined(garden);
    } catch (err: any) {
      setError(err.message ?? "Deelnemen mislukt.");
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <AuthScene />
      <Navbar
        className="navbar-auth"
        brand={
          <div className="gl-brand">
            <LogoMark className="gl-mark" />
            <h1>oogstplan</h1>
          </div>
        }
        actions={<ThemeToggle theme={theme} onToggle={onToggleTheme} />}
      />
      <main className="auth-wrap invite-wrap">
        <section className="auth-card" aria-label="Uitnodiging">
          <div className="auth-card-top">
            <div>
              <h3>Uitnodiging</h3>
            </div>
          </div>
          {error ? (
            <>
              <p className="invite-text" role="alert">{error}</p>
              <button className="btn-primary btn-block auth-submit" onClick={onCancel}>
                Terug naar mijn tuinen
              </button>
            </>
          ) : !info ? (
            <p className="invite-text" role="status">Uitnodiging ophalen…</p>
          ) : (
            <>
              <p className="invite-text">
                <strong>{info.ownerName}</strong> nodigt je uit om mee te werken aan de tuin{" "}
                <strong>{info.name}</strong>.
              </p>
              <button
                className="btn-primary btn-block auth-submit"
                onClick={() => void join()}
                disabled={busy}
              >
                {busy ? "Deelnemen…" : "Deelnemen aan deze tuin"}
              </button>
              <button className="btn-ghost btn-block invite-later" onClick={onCancel}>
                Later
              </button>
            </>
          )}
        </section>
      </main>
      <LegalFooter />
    </div>
  );
}
