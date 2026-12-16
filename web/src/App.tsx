import { Moon } from "./components/Icons";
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
      <div className="stars" aria-hidden />
      <header>
        <a href="/" className="mark">
          <Moon /> <span>Nyx</span>
        </a>
        <p className="tagline">Messages that wait in the dark</p>
      </header>
      <main>{page}</main>
      <footer>
        Encrypted in your browser. The server keeps only ciphertext, and the key never leaves the link.
      </footer>
    </div>
  );
}
