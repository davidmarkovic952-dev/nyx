import { Lock, Moon, Shield } from "./components/Icons";
import { SecurityStrip } from "./components/SecurityStrip";
import { Manage } from "./pages/Manage";
import { Open } from "./pages/Open";
import { Seal } from "./pages/Seal";

export function App() {
  const [, kind, id] = window.location.pathname.split("/");
  const fragment = window.location.hash.slice(1);

  let page = <Seal />;
  if (kind === "d" && id) page = <Open id={id} fragment={fragment} />;
  if (kind === "m" && id) page = <Manage id={id} token={fragment} />;

  return (
    <div className="shell">
      <header className="topbar">
        <a href="/" className="mark">
          <Moon /> Nyx
        </a>
        <a className="toplink" href="https://github.com/davidmarkovic952-dev/nyx" rel="noreferrer">
          GitHub
        </a>
      </header>
      <main>
        {kind ? null : (
          <div className="hero">
            <span className="ring">
              <span className="state-icon"><Shield size={26} /></span>
            </span>
            <h1>Messages that wait.</h1>
            <p>
              Seal a message so it opens once, on a date, or only if you go silent. Nobody but the reader can open
              it, not even us.
            </p>
            <ul className="meta">
              <li>AES-256-GCM</li>
              <li>Two locks</li>
              <li>Zero-knowledge</li>
            </ul>
          </div>
        )}
        {page}
        <p className="e2e">
          <Lock size={12} /> Your messages are end-to-end encrypted. Not even Nyx can read them.
        </p>
        <SecurityStrip />
      </main>
      <footer>
        <span>Nyx · messages that wait</span>
        <a href="https://github.com/davidmarkovic952-dev/nyx" rel="noreferrer">
          Source on GitHub ↗
        </a>
      </footer>
    </div>
  );
}
