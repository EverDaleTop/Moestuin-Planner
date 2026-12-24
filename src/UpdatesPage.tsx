import { useEffect } from "react";
import { Navbar } from "./Navbar";
import { LogoMark } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { LegalFooter } from "./LegalPage";
import { PageLand } from "./PageLand";
import { UserMenu } from "./UserMenu";
import type { Theme } from "./useTheme";
import { CHANGELOG, markUpdatesSeen } from "./changelog";
import "./App.css";

function formatDate(date: string): string {
  // Middag, zodat de datum in geen enkele tijdzone een dag verspringt.
  return new Date(`${date}T12:00:00`).toLocaleDateString("nl-NL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

interface Props {
  /** null als je niet bent ingelogd: dan alleen de themaknop. */
  username: string | null;
  theme: Theme;
  onToggleTheme: () => void;
  onLogout: () => void;
  onOpenProfile: () => void;
}

export function UpdatesPage({ username, theme, onToggleTheme, onLogout, onOpenProfile }: Props) {
  useEffect(() => {
    markUpdatesSeen();
  }, []);

  return (
    <div className="legal-shell updates-shell">
      <Navbar
        className="navbar-legal"
        brand={
          <div className="legal-nav-brand">
            <a
              className="ge-back"
              href="/"
              title="Terug naar tuinen"
              aria-label="Terug naar tuinen"
            >
              <i className="fa-solid fa-arrow-left" aria-hidden="true" />
            </a>
            <div className="gl-brand">
              <LogoMark className="gl-mark" />
              <h1>oogstplan</h1>
            </div>
          </div>
        }
        actions={
          username !== null ? (
            <UserMenu
              username={username}
              theme={theme}
              onToggleTheme={onToggleTheme}
              onLogout={onLogout}
              onOpenProfile={onOpenProfile}
            />
          ) : (
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          )
        }
      />

      <main className="updates-main">
        <h1 className="legal-title">Wat is er nieuw</h1>

        <div className="updates-list">
          {CHANGELOG.map((entry) => (
            <article className="update-row" key={entry.id}>
              <time dateTime={entry.date}>{formatDate(entry.date)}</time>
              <h2>{entry.title}</h2>
              <ul>
                {entry.changes.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </main>

      <PageLand>
        <LegalFooter />
      </PageLand>
    </div>
  );
}
