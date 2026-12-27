import { type ReactNode, useCallback, useEffect, useState } from "react";
import { readLock, waitFor } from "@/lib/lock";
import { useWords } from "@/state/lang";
import { Key } from "./buttons";

const LENGTH = 6;
const waitNow = (): number => {
  const lock = readLock();
  return lock ? waitFor(lock) : 0;
};
/** Persian and Arabic keyboards have digits of their own. */
const digitOf = (sign: string): string | null => {
  const at = "0123456789۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩".indexOf(sign);
  return sign.length === 1 && at >= 0 ? String(at % 10) : null;
};

/**
 * Six dots and the digits under them. `enter` gets every whole code, and says what is wrong with it. Our own keys
 * instead of the phone's: they don't push the page up, and nothing remembers what was typed.
 */
export function CodePad({ enter, extra }: { enter: (code: string) => Promise<string | null>; extra?: ReactNode }) {
  const [typed, setTyped] = useState("");
  const [word, setWord] = useState("");
  const [wait, setWait] = useState(waitNow);
  const { num, lock: t } = useWords();
  const full = typed.length === LENGTH;
  const off = full || wait > 0;

  useEffect(() => {
    if (!wait) return;
    const timer = setInterval(() => setWait(waitNow()), 1000);
    return () => clearInterval(timer);
  }, [wait]);

  const press = useCallback(
    (digit: string) => {
      if (off) return;
      setWord("");
      const code = typed + digit;
      setTyped(code);
      if (code.length < LENGTH) return;
      void enter(code).then((problem) => {
        setTyped("");
        setWord(problem ?? "");
        setWait(waitNow());
      });
    },
    [enter, off, typed],
  );
  const erase = useCallback(() => !full && setTyped(typed.slice(0, -1)), [full, typed]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const digit = digitOf(event.key);
      if (digit !== null) press(digit);
      else if (event.key === "Backspace") erase();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, erase]);

  return (
    <div className="codePad">
      <p className={word ? "codeDots no" : "codeDots"} role="img" aria-label={t.dots(typed.length)}>
        {Array.from({ length: LENGTH }, (_, k) => (
          <i key={k} data-on={k < typed.length} />
        ))}
      </p>
      <p className="codeWord" role="alert">
        {wait ? t.wait(wait) : word}
      </p>
      {/* digits stand the same way round in every language */}
      <div className="codeKeys" dir="ltr">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
          <button key={digit} type="button" disabled={wait > 0} onClick={() => press(String(digit))}>
            {num(digit)}
          </button>
        ))}
        <span>{extra}</span>
        <button type="button" disabled={wait > 0} onClick={() => press("0")}>
          {num(0)}
        </button>
        <Key label={t.erase} icon="erase" size={26} onClick={erase} disabled={!typed} />
      </div>
    </div>
  );
}
