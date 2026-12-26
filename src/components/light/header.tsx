import { openGate } from "@/state/account";
import { go, openSearch, scrollToSection } from "@/state/nav";
import { displayName, getState, setState, useApp } from "@/state/store";
import { Icon } from "../icon";
import { Face } from "../photos";

export function LightHeader() {
  const ready = useApp((s) => s.ready);
  const signed = useApp((s) => s.account !== null);
  const name = useApp(displayName);
  const menu = useApp((s) => s.sheet === "menu" || s.sheet === "hint");
  return (
    <header className="topBar">
      {signed ? (
        <button
          type="button"
          className="accountState"
          onClick={() => setState({ sheet: "profile" })}
          aria-label="Your profile"
          title="Your profile"
        >
          <span className="accountAvatar accountAvatarFallback" aria-hidden="true">
            <Face />
          </span>
          <span className="accountIdentity">{name}</span>
        </button>
      ) : null}
      {ready && !signed ? (
        <button type="button" className="signUp" onClick={openGate}>
          sign up
        </button>
      ) : null}
      {ready ? null : <span />}
      <button type="button" className="topLogo" onClick={toTop} aria-label="Back to top">
        dumpster.
      </button>
      <div className="headerActions">
        <button
          type="button"
          className="searchTrigger"
          onClick={openSearch}
          aria-label="Search dumps"
          title="Search (Cmd/Ctrl + K)"
        >
          <Icon name="search" size={18} />
        </button>
        <button
          type="button"
          className="menuButton"
          onClick={() => setState({ sheet: "menu" })}
          aria-expanded={menu}
          aria-label="Menu"
        >
          <span className="menuLine" />
          <span className="menuLine" />
          <span className="menuLine" />
        </button>
      </div>
    </header>
  );
}

function toTop() {
  if (getState().view === "month") go({ view: "write" });
  scrollToSection(false, 0);
}
