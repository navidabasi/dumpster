import { openGate } from "@/state/account";
import { go, scrollToSection } from "@/state/nav";
import { displayName, getState, setState, useApp } from "@/state/store";
import { Key } from "../buttons";
import { openThemes, useMenu } from "../menu";
import { Icon } from "../icon";
import { Face } from "../photos";

export function LightHeader() {
  const ready = useApp((s) => s.ready);
  const signed = useApp((s) => s.account !== null);
  const name = useApp(displayName);
  return (
    <header className="topBar">
      {signed ? (
        <div className="accountState">
          <span className="accountAvatar accountAvatarFallback" aria-hidden="true">
            <Face />
          </span>
          <span className="accountIdentity">{name}</span>
        </div>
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
          onClick={() => setState({ sheet: "search" })}
          aria-label="Search dumps"
          title="Search (Cmd/Ctrl + K)"
        >
          <Icon name="search" size={18} />
        </button>
        <DropMenu />
      </div>
    </header>
  );
}

function toTop() {
  if (getState().view === "month") go({ view: "write" });
  scrollToSection(false, 0);
}

/** The menu on wide screens. Phones get the one that slides in; see side-menu.tsx. */
function DropMenu() {
  const { open, rows, toggle } = useMenu();
  const who = useApp((s) => (s.account ? displayName(s) : "menu"));
  return (
    <div className="menuRoot" data-pop="1">
      <button type="button" className="menuButton" onClick={toggle} aria-expanded={open} aria-label="Menu">
        <span className="menuLine" />
        <span className="menuLine" />
        <span className="menuLine" />
      </button>
      {open ? (
        <div className="menuPanel">
          <div className="menuTop">
            <span>{who}</span>
            <Key label="Change the theme" icon="theme" onClick={openThemes} />
          </div>
          {rows.map((row) => (
            <button
              key={row.name}
              type="button"
              className={`menuItem${row.on ? " on" : ""}${row.far ? " far" : ""}`}
              onClick={row.go}
            >
              <Icon name={row.icon} size={18} line />
              <span>{row.name}</span>
              <em>{row.note}</em>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
