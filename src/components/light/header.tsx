import { openGate } from "@/state/account";
import { useWords } from "@/state/lang";
import { go, openSearch, scrollToSection } from "@/state/nav";
import { goOwn } from "@/state/sharing";
import { displayName, getState, setState, useApp } from "@/state/store";
import { Icon } from "../icon";
import { Face } from "../photos";

export function LightHeader() {
  const ready = useApp((s) => s.ready);
  const signed = useApp((s) => s.account !== null);
  const name = useApp(displayName);
  const { header: t, gate } = useWords();
  const menu = useApp((s) => s.sheet === "menu" || s.sheet === "hint");
  const visitor = useApp((s) => s.visit !== null);
  if (visitor)
    return (
      <header className="topBar">
        <span />
        <button type="button" className="topLogo" onClick={goOwn} dir="ltr">
          dumpster.
        </button>
        <span />
      </header>
    );
  return (
    <header className="topBar">
      {signed ? (
        <button
          type="button"
          className="accountState"
          onClick={() => setState({ sheet: "profile" })}
          aria-label={t.profile}
          title={t.profile}
        >
          <span className="accountAvatar accountAvatarFallback" aria-hidden="true">
            <Face />
          </span>
          <span className="accountIdentity">{name}</span>
        </button>
      ) : null}
      {ready && !signed ? (
        <button type="button" className="signUp" onClick={openGate}>
          {gate.signUp}
        </button>
      ) : null}
      {ready ? null : <span />}
      <button type="button" className="topLogo" onClick={toTop} dir="ltr" aria-label={t.toTop}>
        dumpster.
      </button>
      <div className="headerActions">
        <button type="button" className="searchTrigger" onClick={openSearch} aria-label={t.search} title={t.searchKeys}>
          <Icon name="search" size={18} />
        </button>
        <button
          type="button"
          className="menuButton"
          onClick={() => setState({ sheet: "menu" })}
          aria-expanded={menu}
          aria-label={t.menu}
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
