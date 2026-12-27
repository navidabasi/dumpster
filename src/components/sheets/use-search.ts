import { useMemo } from "react";
import { plain } from "@/lib/text";
import { closeSheet, showDump } from "@/state/nav";
import { useApp } from "@/state/store";

const MOST = 30;

/** Dumps with these words in them, newest first. */
export function useSearch() {
  const query = useApp((s) => s.query);
  const dumps = useApp((s) => s.dumps);
  const words = plain(query.trim());
  const short = words.length < 2;
  const found = useMemo(
    () => (short ? [] : dumps.filter((dump) => plain(dump.body).includes(words))),
    [dumps, words, short],
  );
  return {
    query,
    words,
    short,
    count: found.length,
    hits: found.slice(0, MOST),
    open: (id: string) => {
      showDump(id);
      closeSheet();
    },
  };
}
