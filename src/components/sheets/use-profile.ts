import { type ChangeEvent, useEffect, useState } from "react";
import { type AvatarChange, IMAGE_TYPES, MAX_AVATAR_BYTES } from "@/data/types";
import { saveProfile } from "@/state/account";
import { wordsNow } from "@/state/lang";
import { closeSheet } from "@/state/nav";
import { usePhotoUrl } from "@/state/photos";
import { displayName, useApp } from "@/state/store";

/** The profile form: nothing is changed until they save. */
export function useProfile() {
  const saved = useApp(displayName);
  const email = useApp((s) => s.account?.email ?? "");
  const savedPhoto = usePhotoUrl(useApp((s) => s.profile?.avatarPath ?? null));
  const [name, setName] = useState(saved);
  const [avatar, setAvatar] = useState<AvatarChange>({ kind: "keep" });
  const [preview, setPreview] = useState<string | null>(null);
  const [peep, setPeep] = useState("");
  const [trouble, setTrouble] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const photo = avatar.kind === "keep" ? savedPhoto : avatar.kind === "set" ? (preview ?? undefined) : undefined;

  function put(file: File, drawn = "") {
    setTrouble("");
    setPeep(drawn);
    setAvatar({ kind: "set", file });
    setPreview(URL.createObjectURL(file));
  }

  return {
    name,
    setName,
    email,
    photo,
    trouble,
    busy,
    pick(event: ChangeEvent<HTMLInputElement>) {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      if (!IMAGE_TYPES.includes(file.type) || file.size > MAX_AVATAR_BYTES) {
        setTrouble(wordsNow().profile.wrongFile);
        return;
      }
      put(file);
    },
    peep,
    /** A drawn face is saved like any photo. */
    async pickPeep(drawn: string) {
      try {
        const answer = await fetch(`/peeps/${drawn}.webp`);
        if (!answer.ok) throw new Error(String(answer.status));
        put(new File([await answer.blob()], `${drawn}.webp`, { type: "image/webp" }), drawn);
      } catch {
        setTrouble(wordsNow().profile.noFace);
      }
    },
    removePhoto() {
      setTrouble("");
      setPeep("");
      setAvatar({ kind: "remove" });
      setPreview(null);
    },
    async save() {
      if (busy) return;
      setBusy(true);
      const problem = await saveProfile(name, avatar);
      setBusy(false);
      if (problem) setTrouble(problem);
      else closeSheet();
    },
  };
}
