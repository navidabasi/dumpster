import type { Metadata } from "next";
import { Lost } from "@/components/lost";

export const metadata: Metadata = { title: "nothing here. dumpster." };

export default function NotFound() {
  return (
    <main className="lost">
      <p className="lostLogo" dir="ltr">
        dumpster.
      </p>
      <Lost />
    </main>
  );
}
