/* eslint-disable @next/next/no-img-element -- small drawings that ship with the app */

import { useWords } from "@/state/lang";

/** Drawn with Open Peeps by Pablo Stanley, https://www.openpeeps.com (CC0). The files are in public/peeps. */
const PEEPS =
  "afro bangs beanie bun beard hijab glasses long turban silver-bun twists bald curls pomp braids bob hat silver mohawk shades waves goatee sleepy bear knots topknot buns rows dreads tall silver-waves cloud fringe wavy ginger side reader pink spikes shiny monk fade buzz undercut quiff captain curl locs".split(
    " ",
  );

/** For anyone who would rather not use a photo of themselves. */
export function Peeps({ chosen, choose, busy }: { chosen: string; choose: (name: string) => void; busy: boolean }) {
  const t = useWords().profile;
  return (
    <div className="peeps" data-list role="group" aria-label={t.faces}>
      {PEEPS.map((name, k) => (
        <button
          key={name}
          type="button"
          aria-label={t.face(name.replace("-", " "), k + 1)}
          aria-pressed={chosen === name}
          disabled={busy}
          onClick={() => choose(name)}
        >
          <img src={`/peeps/${name}.webp`} alt="" width={256} height={256} />
        </button>
      ))}
    </div>
  );
}
