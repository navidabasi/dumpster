import { useCallback, useEffect, useState } from "react";
import { isWaiting } from "@/data/outbox";
import { signOut } from "@/state/account";
import { useWords } from "@/state/lang";
import { openWithBio, openWithCode } from "@/state/lock";
import { useApp } from "@/state/store";
import { Key } from "./buttons";
import { CodePad } from "./code-pad";
import { useBio } from "./sheets/settings";
import { useDialog } from "./sheets/dialog";

/** In front of everything until they show it's them. */
export function LockPage() {
  const ref = useDialog<HTMLElement>();
  const withBio = useApp((s) => s.lock?.bio ?? false);
  const bio = useBio();
  const [forgot, setForgot] = useState(false);
  const { lock: t, settings } = useWords();

  // asks by itself when it comes up; a phone that wants a tap first says no, and then there is the key
  useEffect(() => {
    if (!withBio) return;
    let asking = false; // coming back can be told twice, and each time the phone would ask again
    const ask = async () => {
      if (asking || document.hidden) return;
      asking = true;
      await openWithBio();
      asking = false;
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => document.removeEventListener("visibilitychange", ask);
  }, [withBio]);

  const enter = useCallback(async (code: string) => ((await openWithCode(code)) ? null : t.wrong), [t]);

  return (
    <section ref={ref} tabIndex={-1} className="lock" role="dialog" aria-modal="true" aria-label={t.locked}>
      <p className="script lockLogo" dir="ltr">
        dumpster.
      </p>
      {forgot ? (
        <div className="lockForgot">
          <h2>{t.forgot}</h2>
          <p>{isWaiting() ? t.forgotUnsent : t.forgotBody}</p>
          <button type="button" className="lockGo" onClick={signOut}>
            {t.signOut}
          </button>
          <button type="button" className="lockLink" onClick={() => setForgot(false)}>
            {t.back}
          </button>
        </div>
      ) : (
        <>
          <p className="lockSay">{t.type}</p>
          <CodePad
            enter={enter}
            extra={
              withBio && bio ? (
                <Key
                  label={settings.bio(settings.bioNames[bio])}
                  icon="face"
                  size={28}
                  onClick={() => void openWithBio()}
                />
              ) : null
            }
          />
          <button type="button" className="lockLink" onClick={() => setForgot(true)}>
            {t.forgot}
          </button>
        </>
      )}
    </section>
  );
}
