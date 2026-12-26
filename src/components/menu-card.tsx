import type { CSSProperties } from "react";
import { openGate } from "@/state/account";
import { displayName, setState, useApp } from "@/state/store";
import { Key } from "./buttons";
import { Icon } from "./icon";
import { ThemeHint, ThemeKey, useMenu } from "./menu";
import { Face } from "./photos";
import { RiseCard } from "./rise-card";

const shut = () => setState({ pop: null });

/** The menu that rises from the bottom: on phones, and everywhere in the glowing themes. */
export function MenuCard() {
  const { open, rows } = useMenu();
  const signed = useApp((s) => s.account !== null);
  const name = useApp(displayName);
  return (
    <RiseCard open={open} close={shut} label="Menu" menu>
      <div className="riseTop">
        {signed ? (
          <>
            <span className="riseFace" aria-hidden="true">
              <Face />
            </span>
            <span className="riseName">{name}</span>
          </>
        ) : (
          <button type="button" className="signUpB" onClick={openGate}>
            sign up
          </button>
        )}
        <span className="keys riseKeys">
          <ThemeKey size={22} />
          <Key label="Close the menu" icon="x" size={22} onClick={shut} />
        </span>
      </div>
      <ThemeHint />
      {rows.map((row, k) => (
        <button
          key={row.name}
          type="button"
          className={`riseRow${row.on ? " on" : ""}${row.far ? " far" : ""}`}
          onClick={row.go}
          style={{ "--k": k } as CSSProperties}
        >
          <Icon name={row.icon} size={22} line />
          <span>{row.name}</span>
          <em>{row.note}</em>
        </button>
      ))}
    </RiseCard>
  );
}
