"use client";

import type { ChangeEvent, KeyboardEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import clsx from "clsx";
import { getNextLandfieldName } from "@/lib/folder-name";
import { getSupabaseBrowserClient, hasSupabaseEnv } from "@/lib/supabase";
import type {
  DraftPhoto,
  EntryPhotoWithUrl,
  EntryRecord,
  EntryWithPhotos,
  FolderRecord,
} from "@/lib/types";
import { PhotoStack, type StackPhoto } from "./photo-stack";
import styles from "./dumpster-app.module.css";

const PHOTO_BUCKET = "entry-photos";
const MAX_PHOTOS = 5;
const MAX_PHOTO_SIZE_MB = 8;
const MAX_PHOTO_SIZE_BYTES = MAX_PHOTO_SIZE_MB * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DRAFT_STORAGE_KEY = "dumpster:draft-body";
const PENDING_STORAGE_KEY = "dumpster:pending-submit";

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

function sanitizeFileName(fileName: string): string {
  return fileName.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function DumpsterApp() {
  const [isMissingSupabaseEnv, setIsMissingSupabaseEnv] = useState(!hasSupabaseEnv());
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);

  const [draftBody, setDraftBody] = useState("");
  const [draftPhotos, setDraftPhotos] = useState<DraftPhoto[]>([]);
  const draftPhotosRef = useRef<DraftPhoto[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [defaultFolderId, setDefaultFolderId] = useState<string | null>(null);
  const [entries, setEntries] = useState<EntryWithPhotos[]>([]);

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [email, setEmail] = useState("");
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isAuthBusy, setIsAuthBusy] = useState(false);

  const [isSavingEntry, setIsSavingEntry] = useState(false);
  const [isLoadingEntries, setIsLoadingEntries] = useState(false);
  const [timelineNotice, setTimelineNotice] = useState<string | null>(null);

  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);

  const autoSubmitLockRef = useRef(false);
  const supabaseRef = useRef<SupabaseClient | null>(null);

  const canSubmit = draftBody.trim().length > 0 || draftPhotos.length > 0;
  const isAuthenticated = Boolean(session);

  const composerStackPhotos = useMemo<StackPhoto[]>(
    () =>
      draftPhotos.map((photo, index) => ({
        id: photo.id,
        src: photo.preview_url,
        alt: `Draft photo ${index + 1}`,
      })),
    [draftPhotos],
  );

  const activeFolderName = useMemo(() => {
    if (!defaultFolderId) {
      return "landfield";
    }

    return folders.find((folder) => folder.id === defaultFolderId)?.name ?? "landfield";
  }, [defaultFolderId, folders]);

  const persistPendingFlag = useCallback((value: boolean) => {
    if (typeof window === "undefined") return;

    if (value) {
      window.localStorage.setItem(PENDING_STORAGE_KEY, "1");
      return;
    }

    window.localStorage.removeItem(PENDING_STORAGE_KEY);
  }, []);

  const clearDraftPhotos = useCallback(() => {
    setDraftPhotos((previous) => {
      for (const photo of previous) {
        URL.revokeObjectURL(photo.preview_url);
      }

      return [];
    });
  }, []);

  const clearDraftState = useCallback(() => {
    setDraftBody("");
    clearDraftPhotos();

    if (typeof window !== "undefined") {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  }, [clearDraftPhotos]);

  const clearPendingSubmit = useCallback(() => {
    setPendingSubmit(false);
    persistPendingFlag(false);
  }, [persistPendingFlag]);

  const ensureDefaultFolder = useCallback(async (userId: string): Promise<FolderRecord> => {
    const supabase = supabaseRef.current;
    if (!supabase) {
      throw new Error("Supabase client is not ready yet.");
    }

    const listFolders = async () => {
      const { data, error } = await supabase
        .from("folders")
        .select("id, name, is_default, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: true });

      if (error) {
        throw error;
      }

      return (data ?? []) as FolderRecord[];
    };

    const existingFolders = await listFolders();
    const existingDefault = existingFolders.find((folder) => folder.is_default);

    if (existingDefault) {
      setFolders(existingFolders);
      setDefaultFolderId(existingDefault.id);
      return existingDefault;
    }

    const newFolderName = getNextLandfieldName(existingFolders.map((folder) => folder.name));
    const { data: createdFolder, error: createError } = await supabase
      .from("folders")
      .insert({ user_id: userId, name: newFolderName, is_default: true })
      .select("id, name, is_default, created_at")
      .single();

    if (createError) {
      const fallbackFolders = await listFolders();
      const fallbackDefault = fallbackFolders.find((folder) => folder.is_default) ?? fallbackFolders[0];

      if (!fallbackDefault) {
        throw createError;
      }

      setFolders(fallbackFolders);
      setDefaultFolderId(fallbackDefault.id);
      return fallbackDefault;
    }

    const folder = createdFolder as FolderRecord;
    setFolders([...existingFolders, folder]);
    setDefaultFolderId(folder.id);
    return folder;
  }, []);

  const loadEntries = useCallback(async (userId: string) => {
    const supabase = supabaseRef.current;
    if (!supabase) return;

    setIsLoadingEntries(true);

    try {
      const { data, error } = await supabase
        .from("entries")
        .select(
          "id, folder_id, body, created_at, updated_at, entry_photos(id, entry_id, storage_path, mime_type, size_bytes, display_order, created_at)",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

      if (error) {
        throw error;
      }

      const entryRows = (data ?? []) as EntryRecord[];
      const entriesWithSignedUrls: EntryWithPhotos[] = await Promise.all(
        entryRows.map(async (entry) => {
          const photos = [...(entry.entry_photos ?? [])].sort(
            (a, b) => a.display_order - b.display_order,
          );

          const photosWithUrl: EntryPhotoWithUrl[] = await Promise.all(
            photos.map(async (photo) => {
              const { data: signedData, error: signedUrlError } = await supabase
                .storage
                .from(PHOTO_BUCKET)
                .createSignedUrl(photo.storage_path, 60 * 60);

              return {
                ...photo,
                signed_url: signedUrlError ? null : signedData.signedUrl,
              };
            }),
          );

          return {
            ...entry,
            entry_photos: photosWithUrl,
          };
        }),
      );

      setEntries(entriesWithSignedUrls);
      setTimelineNotice(null);
    } catch (error) {
      setTimelineNotice(toErrorMessage(error));
    } finally {
      setIsLoadingEntries(false);
    }
  }, []);

  const submitEntry = useCallback(async () => {
    const supabase = supabaseRef.current;
    const userId = session?.user.id;

    if (!supabase || !userId) {
      return;
    }

    const body = draftBody.trim();
    if (!body && draftPhotos.length === 0) {
      setTimelineNotice("Write something before you dump it.");
      return;
    }

    setIsSavingEntry(true);

    try {
      const folder = defaultFolderId
        ? (folders.find((item) => item.id === defaultFolderId) ?? (await ensureDefaultFolder(userId)))
        : await ensureDefaultFolder(userId);

      const entryId = crypto.randomUUID();
      const { error: entryError } = await supabase.from("entries").insert({
        id: entryId,
        user_id: userId,
        folder_id: folder.id,
        body,
      });

      if (entryError) {
        throw entryError;
      }

      const uploadedPaths: string[] = [];

      try {
        if (draftPhotos.length > 0) {
          const photoRows: Array<{
            entry_id: string;
            user_id: string;
            storage_path: string;
            mime_type: string;
            size_bytes: number;
            display_order: number;
          }> = [];

          for (const [index, draftPhoto] of draftPhotos.entries()) {
            const fileName = `${Date.now()}-${index}-${sanitizeFileName(draftPhoto.file.name)}`;
            const storagePath = `${userId}/${entryId}/${fileName}`;

            const { error: uploadError } = await supabase.storage
              .from(PHOTO_BUCKET)
              .upload(storagePath, draftPhoto.file, {
                contentType: draftPhoto.file.type,
                upsert: false,
              });

            if (uploadError) {
              throw uploadError;
            }

            uploadedPaths.push(storagePath);
            photoRows.push({
              entry_id: entryId,
              user_id: userId,
              storage_path: storagePath,
              mime_type: draftPhoto.file.type,
              size_bytes: draftPhoto.file.size,
              display_order: index,
            });
          }

          const { error: photosError } = await supabase.from("entry_photos").insert(photoRows);
          if (photosError) {
            throw photosError;
          }
        }
      } catch (error) {
        if (uploadedPaths.length > 0) {
          await supabase.storage.from(PHOTO_BUCKET).remove(uploadedPaths);
        }

        await supabase.from("entries").delete().eq("id", entryId).eq("user_id", userId);
        throw error;
      }

      clearDraftState();
      clearPendingSubmit();
      await loadEntries(userId);
    } catch (error) {
      setTimelineNotice(toErrorMessage(error));
    } finally {
      setIsSavingEntry(false);
    }
  }, [
    clearDraftState,
    clearPendingSubmit,
    defaultFolderId,
    draftBody,
    draftPhotos,
    ensureDefaultFolder,
    folders,
    loadEntries,
    session?.user.id,
  ]);

  useEffect(() => {
    draftPhotosRef.current = draftPhotos;
  }, [draftPhotos]);

  useEffect(() => {
    return () => {
      for (const photo of draftPhotosRef.current) {
        URL.revokeObjectURL(photo.preview_url);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const cachedBody = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (cachedBody) {
      setDraftBody(cachedBody);
    }

    const pendingFromStorage = window.localStorage.getItem(PENDING_STORAGE_KEY) === "1";
    if (pendingFromStorage) {
      setPendingSubmit(true);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (draftBody.trim().length > 0) {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, draftBody);
      return;
    }

    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  }, [draftBody]);

  useEffect(() => {
    if (!hasSupabaseEnv()) {
      setIsMissingSupabaseEnv(true);
      setIsAuthReady(true);
      return;
    }

    try {
      supabaseRef.current = getSupabaseBrowserClient();
    } catch (error) {
      setIsMissingSupabaseEnv(true);
      setTimelineNotice(toErrorMessage(error));
      setIsAuthReady(true);
      return;
    }

    const supabase = supabaseRef.current;
    if (!supabase) {
      setIsAuthReady(true);
      return;
    }

    let isMounted = true;

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!isMounted) return;

      if (error) {
        setTimelineNotice(toErrorMessage(error));
      }

      setSession(data.session);
      setIsAuthReady(true);
      setIsMissingSupabaseEnv(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return;
      setSession(nextSession);

      if (nextSession) {
        setIsAuthModalOpen(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) {
      setFolders([]);
      setDefaultFolderId(null);
      setEntries([]);
      return;
    }

    void (async () => {
      try {
        await ensureDefaultFolder(userId);
        await loadEntries(userId);
      } catch (error) {
        setTimelineNotice(toErrorMessage(error));
      }
    })();
  }, [ensureDefaultFolder, loadEntries, session?.user.id]);

  useEffect(() => {
    if (!session || !pendingSubmit || autoSubmitLockRef.current) {
      return;
    }

    if (!draftBody.trim() && draftPhotos.length === 0) {
      clearPendingSubmit();
      return;
    }

    autoSubmitLockRef.current = true;
    void submitEntry().finally(() => {
      autoSubmitLockRef.current = false;
    });
  }, [clearPendingSubmit, draftBody, draftPhotos.length, pendingSubmit, session, submitEntry]);

  useEffect(() => {
    if (!isMenuOpen) return;

    const handleOutsideClick = (event: globalThis.MouseEvent) => {
      if (!menuRef.current) return;

      if (!menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };

    window.addEventListener("mousedown", handleOutsideClick);
    return () => {
      window.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [isMenuOpen]);

  const handleTrySubmit = useCallback(async () => {
    if (!canSubmit) {
      setTimelineNotice("Write something before you dump it.");
      return;
    }

    if (!session) {
      setPendingSubmit(true);
      persistPendingFlag(true);
      setAuthNotice(null);
      setIsAuthModalOpen(true);
      return;
    }

    await submitEntry();
  }, [canSubmit, persistPendingFlag, session, submitEntry]);

  const handleComposerKeyDown = useCallback(
    async (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        await handleTrySubmit();
      }
    },
    [handleTrySubmit],
  );

  const handleAttachPhotos = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const selectedFiles = Array.from(event.target.files ?? []);
      event.target.value = "";

      if (selectedFiles.length === 0) {
        return;
      }

      if (!session) {
        setTimelineNotice("Create an account to attach photos.");
        return;
      }

      const remainingSlots = MAX_PHOTOS - draftPhotos.length;
      if (remainingSlots <= 0) {
        setTimelineNotice(`You can attach up to ${MAX_PHOTOS} photos.`);
        return;
      }

      let hasValidationError = false;
      const nextPhotos: DraftPhoto[] = [];

      for (const file of selectedFiles.slice(0, remainingSlots)) {
        if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
          hasValidationError = true;
          continue;
        }

        if (file.size > MAX_PHOTO_SIZE_BYTES) {
          hasValidationError = true;
          continue;
        }

        nextPhotos.push({
          id: crypto.randomUUID(),
          file,
          preview_url: URL.createObjectURL(file),
        });
      }

      if (selectedFiles.length > remainingSlots || hasValidationError) {
        setTimelineNotice(
          `Use JPG, PNG, or WEBP under ${MAX_PHOTO_SIZE_MB}MB, with up to ${MAX_PHOTOS} photos per dump.`,
        );
      }

      if (nextPhotos.length > 0) {
        setDraftPhotos((previous) => [...previous, ...nextPhotos]);
      }
    },
    [draftPhotos.length, session],
  );

  const handleRemoveDraftPhoto = useCallback((photoId: string) => {
    setDraftPhotos((previous) => {
      const target = previous.find((photo) => photo.id === photoId);
      if (target) {
        URL.revokeObjectURL(target.preview_url);
      }

      return previous.filter((photo) => photo.id !== photoId);
    });
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    const supabase = supabaseRef.current;
    if (!supabase) return;

    setIsAuthBusy(true);
    setAuthNotice(null);

    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(DRAFT_STORAGE_KEY, draftBody);
        persistPendingFlag(true);
      }

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
        },
      });

      if (error) {
        throw error;
      }
    } catch (error) {
      setAuthNotice(toErrorMessage(error));
      setIsAuthBusy(false);
    }
  }, [draftBody, persistPendingFlag]);

  const handleMagicLink = useCallback(async () => {
    const supabase = supabaseRef.current;
    if (!supabase) return;

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setAuthNotice("Enter your email to receive the magic link.");
      return;
    }

    setIsAuthBusy(true);
    setAuthNotice(null);

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
        },
      });

      if (error) {
        throw error;
      }

      setAuthNotice("Magic link sent. Open your email, then return here.");
    } catch (error) {
      setAuthNotice(toErrorMessage(error));
    } finally {
      setIsAuthBusy(false);
    }
  }, [email]);

  const closeAuthModal = useCallback(() => {
    setIsAuthModalOpen(false);
    setAuthNotice(null);
    setEmail("");
    clearPendingSubmit();
  }, [clearPendingSubmit]);

  const handleDeleteEntry = useCallback(
    async (entry: EntryWithPhotos) => {
      const supabase = supabaseRef.current;
      const userId = session?.user.id;
      if (!supabase || !userId) return;

      if (!window.confirm("Delete this dump?")) {
        return;
      }

      setBusyEntryId(entry.id);

      try {
        const { error } = await supabase
          .from("entries")
          .delete()
          .eq("id", entry.id)
          .eq("user_id", userId);

        if (error) {
          throw error;
        }

        const paths = entry.entry_photos.map((photo) => photo.storage_path);
        if (paths.length > 0) {
          await supabase.storage.from(PHOTO_BUCKET).remove(paths);
        }

        if (editingEntryId === entry.id) {
          setEditingEntryId(null);
          setEditingBody("");
        }

        await loadEntries(userId);
      } catch (error) {
        setTimelineNotice(toErrorMessage(error));
      } finally {
        setBusyEntryId(null);
      }
    },
    [editingEntryId, loadEntries, session?.user.id],
  );

  const handleSaveEdit = useCallback(async () => {
    const supabase = supabaseRef.current;
    const userId = session?.user.id;

    if (!supabase || !userId || !editingEntryId) {
      return;
    }

    const body = editingBody.trim();
    if (!body) {
      setTimelineNotice("Edited entry cannot be empty.");
      return;
    }

    setIsSavingEdit(true);

    try {
      const { error } = await supabase
        .from("entries")
        .update({ body, updated_at: new Date().toISOString() })
        .eq("id", editingEntryId)
        .eq("user_id", userId);

      if (error) {
        throw error;
      }

      setEditingEntryId(null);
      setEditingBody("");
      await loadEntries(userId);
    } catch (error) {
      setTimelineNotice(toErrorMessage(error));
    } finally {
      setIsSavingEdit(false);
    }
  }, [editingBody, editingEntryId, loadEntries, session?.user.id]);

  const handleRemoveEntryPhoto = useCallback(
    async (entryId: string, photo: EntryPhotoWithUrl) => {
      const supabase = supabaseRef.current;
      const userId = session?.user.id;
      if (!supabase || !userId) return;

      setBusyEntryId(entryId);

      try {
        const { error } = await supabase
          .from("entry_photos")
          .delete()
          .eq("id", photo.id)
          .eq("entry_id", entryId)
          .eq("user_id", userId);

        if (error) {
          throw error;
        }

        await supabase.storage.from(PHOTO_BUCKET).remove([photo.storage_path]);
        await loadEntries(userId);
      } catch (error) {
        setTimelineNotice(toErrorMessage(error));
      } finally {
        setBusyEntryId(null);
      }
    },
    [loadEntries, session?.user.id],
  );

  const handleSignOut = useCallback(async () => {
    const supabase = supabaseRef.current;
    if (!supabase) return;

    const { error } = await supabase.auth.signOut();
    if (error) {
      setTimelineNotice(toErrorMessage(error));
      return;
    }

    setIsMenuOpen(false);
    setEditingEntryId(null);
    setEditingBody("");
  }, []);

  if (isMissingSupabaseEnv) {
    return (
      <div className={styles.shell}>
        <div className={styles.lavaBackdrop} />
        <div className={styles.texture} />
        <section className={styles.setupState}>
          <h1>dumpster.</h1>
          <p>
            Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
            to run this app.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      <div className={styles.lavaBackdrop} />
      <div className={styles.texture} />

      <header className={styles.topBar}>
        <div className={styles.accountState}>
          {isAuthenticated ? session?.user.email ?? "signed in" : "guest mode"}
        </div>
        <div ref={menuRef} className={styles.menuRoot}>
          <button
            type="button"
            className={styles.menuButton}
            onClick={() => setIsMenuOpen((open) => !open)}
            aria-expanded={isMenuOpen}
            aria-label="Open menu"
          >
            menu
          </button>
          {isMenuOpen ? (
            <div className={styles.menuPanel}>
              <button type="button" className={clsx(styles.menuItem, styles.activeMenuItem)}>
                Timeline
              </button>
              <button type="button" className={styles.menuItem} disabled>
                Calendar (soon)
              </button>
              <button type="button" className={styles.menuItem} disabled>
                Monthly (soon)
              </button>
              <button type="button" className={styles.menuItem} disabled>
                Yearly (soon)
              </button>
              <div className={styles.menuDivider} />
              {isAuthenticated ? (
                <button type="button" className={styles.menuItem} onClick={handleSignOut}>
                  Sign out
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    setAuthNotice(null);
                    setIsAuthModalOpen(true);
                  }}
                >
                  Sign in
                </button>
              )}
            </div>
          ) : null}
        </div>
      </header>

      <main className={styles.snapScroller}>
        <section className={styles.snapSection}>
          <div className={styles.sectionInner}>
            <div className={styles.titleBlock}>
              <h1>dumpster.</h1>
              <p>
                dump your ideas, thoughts, or journal.
                <br />
                write it, add photos, get it out.
              </p>
            </div>

            <div className={styles.composerWrap}>
              <article className={styles.card}>
                <label htmlFor="dumpster-composer" className={styles.label}>
                  what&apos;s on your mind?
                </label>
                <textarea
                  id="dumpster-composer"
                  className={styles.textarea}
                  placeholder="brain feels messy today..."
                  value={draftBody}
                  onChange={(event) => setDraftBody(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  rows={7}
                />
                <div className={styles.cardFooter}>
                  <div className={styles.controlsLeft}>
                    <input
                      ref={fileInputRef}
                      className={styles.hiddenInput}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={handleAttachPhotos}
                      disabled={!isAuthenticated}
                    />
                    <button
                      type="button"
                      className={styles.iconButton}
                      onClick={() => fileInputRef.current?.click()}
                      disabled={!isAuthenticated}
                      title={
                        isAuthenticated
                          ? "Attach photos"
                          : "Create an account to attach photos and sketches."
                      }
                    >
                      img
                    </button>
                    <button
                      type="button"
                      className={styles.iconButton}
                      disabled
                      title="Sketching is coming soon. Account required."
                    >
                      sk
                    </button>
                    <span className={styles.photoMeta}>
                      {draftPhotos.length > 0
                        ? `${draftPhotos.length} photo${draftPhotos.length > 1 ? "s" : ""} attached`
                        : isAuthenticated
                          ? `attach up to ${MAX_PHOTOS} photos`
                          : "photos need an account"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.submitButton}
                    onClick={() => {
                      void handleTrySubmit();
                    }}
                    disabled={isSavingEntry || !canSubmit || !isAuthReady}
                  >
                    {isSavingEntry ? "dumping..." : "dump it."}
                  </button>
                </div>
              </article>

              {composerStackPhotos.length > 0 ? (
                <PhotoStack
                  photos={composerStackPhotos}
                  className={styles.composerStack}
                  onRemovePhoto={handleRemoveDraftPhoto}
                />
              ) : null}
            </div>

            <div className={styles.metaBar}>
              <span>folder: {activeFolderName}</span>
              <span>Ctrl/Cmd + Enter to dump</span>
            </div>

            {timelineNotice ? <p className={styles.notice}>{timelineNotice}</p> : null}
          </div>
        </section>

        {isLoadingEntries ? (
          <section className={styles.snapSection}>
            <div className={styles.emptyState}>loading your timeline...</div>
          </section>
        ) : null}

        {!isLoadingEntries && entries.length === 0 ? (
          <section className={styles.snapSection}>
            <div className={styles.emptyState}>your timeline is empty. first dump starts it.</div>
          </section>
        ) : null}

        {entries.map((entry) => {
          const isEditing = editingEntryId === entry.id;
          const stackPhotos: StackPhoto[] = entry.entry_photos
            .filter((photo) => photo.signed_url)
            .map((photo, index) => ({
              id: photo.id,
              src: photo.signed_url as string,
              alt: `Entry photo ${index + 1}`,
            }));

          return (
            <section key={entry.id} className={styles.snapSection}>
              <div className={styles.timelineWrap}>
                <article className={clsx(styles.card, styles.timelineCard)}>
                  <header className={styles.timelineHeader}>
                    <span>{formatDate(entry.created_at)}</span>
                    <span>{activeFolderName}</span>
                  </header>

                  {isEditing ? (
                    <textarea
                      className={clsx(styles.textarea, styles.editTextarea)}
                      value={editingBody}
                      onChange={(event) => setEditingBody(event.target.value)}
                      rows={7}
                    />
                  ) : (
                    <p className={styles.entryBody}>{entry.body}</p>
                  )}

                  <div className={styles.timelineActions}>
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          className={styles.ghostButton}
                          onClick={() => {
                            setEditingEntryId(null);
                            setEditingBody("");
                          }}
                          disabled={isSavingEdit}
                        >
                          cancel
                        </button>
                        <button
                          type="button"
                          className={styles.submitButton}
                          onClick={() => {
                            void handleSaveEdit();
                          }}
                          disabled={isSavingEdit}
                        >
                          {isSavingEdit ? "saving..." : "save"}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={styles.ghostButton}
                          onClick={() => {
                            setEditingEntryId(entry.id);
                            setEditingBody(entry.body);
                          }}
                        >
                          edit
                        </button>
                        <button
                          type="button"
                          className={styles.dangerButton}
                          onClick={() => {
                            void handleDeleteEntry(entry);
                          }}
                          disabled={busyEntryId === entry.id}
                        >
                          delete
                        </button>
                      </>
                    )}
                  </div>
                </article>

                {stackPhotos.length > 0 ? (
                  <PhotoStack
                    photos={stackPhotos}
                    className={styles.timelineStack}
                    onRemovePhoto={
                      isEditing
                        ? (photoId) => {
                            const photo = entry.entry_photos.find((item) => item.id === photoId);
                            if (photo) {
                              void handleRemoveEntryPhoto(entry.id, photo);
                            }
                          }
                        : undefined
                    }
                    disabled={busyEntryId === entry.id}
                  />
                ) : null}
              </div>
            </section>
          );
        })}
      </main>

      {isAuthModalOpen ? (
        <div className={styles.modalBackdrop}>
          <div className={styles.modalCard}>
            <h2>sign up to save this dump</h2>
            <p>
              your text is still here. create an account and we&apos;ll save it right away.
            </p>
            <button
              type="button"
              className={styles.submitButton}
              onClick={() => {
                void handleGoogleSignIn();
              }}
              disabled={isAuthBusy}
            >
              continue with google
            </button>

            <div className={styles.authDivider}>or email magic link</div>

            <div className={styles.emailRow}>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className={styles.emailInput}
                disabled={isAuthBusy}
              />
              <button
                type="button"
                className={styles.ghostButton}
                onClick={() => {
                  void handleMagicLink();
                }}
                disabled={isAuthBusy}
              >
                send link
              </button>
            </div>

            {authNotice ? <p className={styles.notice}>{authNotice}</p> : null}

            <button type="button" className={styles.modalClose} onClick={closeAuthModal}>
              not now
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
