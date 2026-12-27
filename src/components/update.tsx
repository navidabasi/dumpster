import { useEffect, useState } from "react";
import { takeUpdate, watchForUpdates } from "@/lib/update";
import { useWords } from "@/state/lang";
import { Key } from "./buttons";

/** Looks for a new version when the app opens and each time someone comes back to it. */
export function Update() {
  const [waiting, setWaiting] = useState(false);
  const t = useWords().update;
  useEffect(() => watchForUpdates(() => setWaiting(true)), []);

  if (!waiting) return null;
  return (
    <div className="toast update">
      <span>{t.ready}</span>
      <button type="button" className="refresh" onClick={takeUpdate}>
        {t.refresh}
      </button>
      <Key label={t.later} icon="x" size={18} onClick={() => setWaiting(false)} />
    </div>
  );
}
