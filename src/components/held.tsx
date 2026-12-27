import type { MouseEvent } from "react";
import { again } from "@/data/outbox";
import { signInAgain } from "@/state/account";
import { useWords } from "@/state/lang";
import { useApp } from "@/state/store";
import { Icon } from "./icon";

/** One line on a dump that is still only on this phone: why, and a way to try again now. */
export function Held({ id }: { id: string }) {
  const why = useApp((s) => s.held[id]);
  const { held: t, trouble, gate } = useWords();
  if (!why) return null;
  const out = why === "signed-out";
  const stuck = why !== "offline" && why !== "unreachable" && why !== "busy" && why !== "unknown";
  const act = (event: MouseEvent) => {
    event.stopPropagation(); // a tap on a dump starts editing it
    if (out) signInAgain();
    else void again();
  };
  return (
    <p className="held" role="status">
      <Icon name={why === "sending" ? "up" : "phone"} size={16} />
      <span>{why === "sending" ? t.sending : stuck ? trouble[why] : t.here}</span>
      {why === "sending" ? null : (
        <button type="button" onClick={act}>
          {out ? gate.signIn : t.again}
        </button>
      )}
    </p>
  );
}
