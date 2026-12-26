import type { CSSProperties } from "react";
import { openGate } from "@/state/account";
import { displayName, setState, useApp } from "@/state/store";
import { Key } from "./buttons";
import { Icon } from "./icon";
import { openThemes, useMenu } from "./menu";
import { Face } from "./photos";

const shut = () => setState({ pop: null });

/** The menu that slides in from the side: on phones, and everywhere in the other themes. */
export function SideMenu() {
  const { open, rows } = useMenu();
  const signed = useApp((s) => s.account !== null);
  const name = useApp(displayName);
  return (
    <div className={open ? "side open" : "side"} aria-hidden={!open} data-pop="1">
      <div className="sideShade" onClick={shut} />
      <nav className="sideIn" aria-label="Menu">
        <div className="sideTop">
          {signed ? (
            <>
              <span className="sideFace" aria-hidden="true">
                <Face />
              </span>
              <span className="sideName">{name}</span>
            </>
          ) : (
            <button type="button" className="signUpB" onClick={openGate}>
              sign up
            </button>
          )}
          <span className="keys sideKeys">
            <Key label="Change the theme" icon="theme" size={22} onClick={openThemes} />
            <Key label="Close the menu" icon="x" size={22} onClick={shut} />
          </span>
        </div>
        {rows.map((row, k) => (
          <button
            key={row.name}
            type="button"
            className={`sideRow${row.on ? " on" : ""}${row.far ? " far" : ""}`}
            onClick={row.go}
            style={{ "--k": k } as CSSProperties}
          >
            <Icon name={row.icon} size={22} line />
            <span>{row.name}</span>
            <em>{row.note}</em>
          </button>
        ))}
      </nav>
    </div>
  );
}
