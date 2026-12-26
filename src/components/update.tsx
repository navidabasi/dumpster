import { useEffect, useState } from "react";
import { isOutdated } from "@/lib/update";
import { Key } from "./buttons";

/** Looks for a new version when the app opens and each time someone comes back to it. */
export function Update() {
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    const check = () => {
      if (!document.hidden) void isOutdated().then((is) => is && setWaiting(true));
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);

  if (!waiting) return null;
  return (
    <div className="toast update">
      <span>a new version is ready.</span>
      {/* what they were writing is kept, see state/draft.ts */}
      <button type="button" className="refresh" onClick={() => location.reload()}>
        refresh
      </button>
      <Key label="Not now" icon="x" size={18} onClick={() => setWaiting(false)} />
    </div>
  );
}
