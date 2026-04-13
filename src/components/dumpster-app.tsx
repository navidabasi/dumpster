"use client";
/* eslint-disable @next/next/no-img-element */

import type { CSSProperties, ChangeEvent, KeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import clsx from "clsx";
import { getNextlandfillName } from "@/lib/folder-name";
import {
  getSupabaseBrowserClient,
  hasSupabasePublicEnv,
  resolveSupabasePublicEnv,
  setBrowserSupabasePublicConfig,
} from "@/lib/supabase";
import type {
  CalendarMonthData,
  DraftPhoto,
  EntryPhotoRecord,
  EntryPhotoWithUrl,
  EntryRecord,
  SearchResultItem,
  EntryWithPhotos,
  FolderRecord,
  ProfileRecord,
  ProfileWithAvatar,
} from "@/lib/types";
import { PhotoStack, type StackPhoto } from "./photo-stack";
import { CalendarView } from "./calendar-view";
import styles from "./dumpster-app.module.css";
import startupSoundData from "@/lib/startup-sound";

const PHOTO_BUCKET = "entry-photos";
const PROFILE_BUCKET = "profile-photos";
const MAX_PHOTOS = 5;
const MAX_PHOTO_SIZE_MB = 8;
const MAX_PHOTO_SIZE_BYTES = MAX_PHOTO_SIZE_MB * 1024 * 1024;
const MAX_AVATAR_SIZE_MB = 5;
const MAX_AVATAR_SIZE_BYTES = MAX_AVATAR_SIZE_MB * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DRAFT_STORAGE_KEY = "dumpster:draft-body";
const PENDING_STORAGE_KEY = "dumpster:pending-submit";
const TIMELINE_PAGE_SIZE = 10;
const SEARCH_RESULT_LIMIT = 20;
const SEARCH_DEBOUNCE_MS = 300;
const MIN_SEARCH_CHARS = 2;
const ENTRY_QUERY_SELECT =
  "id, folder_id, body, created_at, updated_at, entry_photos(id, entry_id, storage_path, mime_type, size_bytes, display_order, created_at)";

// Preload the startup sound at module level so it's decoded and ready before the user clicks
const startupAudio = typeof window !== "undefined"
  ? (() => {
    const a = new Audio(startupSoundData);
    a.preload = "auto";
    a.volume = 0.75;
    return a;
  })()
  : null;

type ConfirmDialogState =
  | { kind: "idle" }
  | { kind: "delete-draft-photo"; photoId: string }
  | { kind: "delete-entry"; entry: EntryWithPhotos }
  | { kind: "delete-entries"; entries: EntryWithPhotos[] }
  | { kind: "delete-selected-photo"; entryId: string; photo: EntryPhotoWithUrl };

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

function sanitizeFileName(fileName: string): string {
  return fileName.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
}

const mediumDateFmt = typeof Intl !== "undefined"
  ? new Intl.DateTimeFormat("en", { dateStyle: "medium" })
  : null;

function formatDate(value: string): string {
  if (mediumDateFmt) return mediumDateFmt.format(new Date(value));
  return new Date(value).toLocaleDateString("en");
}

function toLocalDateInputValue(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) {
    return "";
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getStorageFileName(storagePath: string): string {
  const parts = storagePath.split("/");
  return parts[parts.length - 1] ?? "photo.jpg";
}

function getAvatarExtension(mimeType: string): string {
  switch (mimeType) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return "jpg";
  }
}

function mergeEntriesById(existing: EntryWithPhotos[], incoming: EntryWithPhotos[]): EntryWithPhotos[] {
  if (incoming.length === 0) return existing;

  const merged = [...existing];
  const seen = new Set(existing.map((entry) => entry.id));
  for (const entry of incoming) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    merged.push(entry);
  }
  return merged;
}

function getMonthBoundsUtc(year: number, month: number): { startIso: string; endIso: string } {
  const start = new Date(Date.UTC(year, month, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0));
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

type DumpsterAppProps = {
  /** Passed from the server page so env is available even when the client bundle lacks NEXT_PUBLIC_* at build time. */
  supabaseUrl?: string | null;
  supabaseAnonKey?: string | null;
};

export function DumpsterApp({ supabaseUrl, supabaseAnonKey }: DumpsterAppProps = {}) {
  const supabaseEnvProps = { url: supabaseUrl, key: supabaseAnonKey };
  const [isMissingSupabaseEnv, setIsMissingSupabaseEnv] = useState(
    () => !hasSupabasePublicEnv(supabaseEnvProps),
  );
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);

  const [draftBody, setDraftBody] = useState("");
  const [composerInputHeight, setComposerInputHeight] = useState(248);
  const [isComposerToolsOpen, setIsComposerToolsOpen] = useState(false);
  const [draftPhotos, setDraftPhotos] = useState<DraftPhoto[]>([]);
  const draftPhotosRef = useRef<DraftPhoto[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerToolsRef = useRef<HTMLDivElement | null>(null);

  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [defaultFolderId, setDefaultFolderId] = useState<string | null>(null);
  const [entries, setEntries] = useState<EntryWithPhotos[]>([]);

  const [profile, setProfile] = useState<ProfileWithAvatar | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [profileDisplayNameDraft, setProfileDisplayNameDraft] = useState("");
  const [profileAvatarDraftFile, setProfileAvatarDraftFile] = useState<File | null>(null);
  const [profileAvatarDraftUrl, setProfileAvatarDraftUrl] = useState<string | null>(null);
  const [isProfileAvatarRemoved, setIsProfileAvatarRemoved] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const profileInputRef = useRef<HTMLInputElement | null>(null);

  const [currentView, setCurrentView] = useState<"timeline" | "calendar">("timeline");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isAuthBusy, setIsAuthBusy] = useState(false);

  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({ kind: "idle" });
  const [isConfirmBusy, setIsConfirmBusy] = useState(false);

  const [isSavingEntry, setIsSavingEntry] = useState(false);
  const [isLoadingEntries, setIsLoadingEntries] = useState(false);
  const [timelineNotice, setTimelineNotice] = useState<string | null>(null);

  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState("");
  const [editingDateTime, setEditingDateTime] = useState("");
  const [editingInputHeight, setEditingInputHeight] = useState(206);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);
  const [timelineOffset, setTimelineOffset] = useState(0);
  const [hasMoreEntries, setHasMoreEntries] = useState(false);
  const [isLoadingMoreEntries, setIsLoadingMoreEntries] = useState(false);
  const [calendarRefreshToken, setCalendarRefreshToken] = useState(0);
  const [sectionVisibility, setSectionVisibility] = useState<Record<string, number>>({ composer: 1 });
  const [selectedPhotoEntryId, setSelectedPhotoEntryId] = useState<string | null>(null);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [isNearTop, setIsNearTop] = useState(true);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchRequestIdRef = useRef(0);

  const autoSubmitLockRef = useRef(false);
  const supabaseRef = useRef<SupabaseClient | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLElement | null>(null);
  const sectionVisibilityRef = useRef<Record<string, number>>({ composer: 1 });
  const cardNodesRef = useRef<Record<string, HTMLElement | null>>({});
  const loadMoreTriggerRef = useRef<HTMLDivElement | null>(null);
  const wheelAccumulatorRef = useRef(0);
  const wheelLockUntilRef = useRef(0);
  const spotlightFrameRef = useRef<number | null>(null);
  const spotlightAnimFrameRef = useRef<number | null>(null);
  const requestSpotlightUpdateRef = useRef<() => void>(() => { });
  const spotTargetRef = useRef({ x: 0, y: 0, rx: 0, ry: 0 });
  const spotCurrentRef = useRef({ x: 0, y: 0, rx: 0, ry: 0, initialized: false });

  const canSubmit = draftBody.trim().length > 0 || draftPhotos.length > 0;
  const isAuthenticated = Boolean(session);
  const visibleEntries = entries;
  const visibleSectionIds = useMemo(
    () => ["composer", ...visibleEntries.map((entry) => entry.id)],
    [visibleEntries],
  );
  const visibleSectionIdsKey = useMemo(() => visibleSectionIds.join("|"), [visibleSectionIds]);
  const selectedPhotoEntry = useMemo(
    () =>
      selectedPhotoEntryId
        ? entries.find((entry) => entry.id === selectedPhotoEntryId) ?? null
        : null,
    [entries, selectedPhotoEntryId],
  );
  const selectedPhotoEntryPhotos = useMemo(
    () => selectedPhotoEntry?.entry_photos.filter((photo) => photo.signed_url) ?? [],
    [selectedPhotoEntry],
  );
  const selectedPhoto = useMemo(
    () =>
      selectedPhotoEntryPhotos.find((photo) => photo.id === selectedPhotoId) ??
      selectedPhotoEntryPhotos[0] ??
      null,
    [selectedPhotoEntryPhotos, selectedPhotoId],
  );
  const selectedPhotoIndex = useMemo(
    () =>
      selectedPhoto ? selectedPhotoEntryPhotos.findIndex((photo) => photo.id === selectedPhoto.id) : -1,
    [selectedPhoto, selectedPhotoEntryPhotos],
  );

  const activeSectionId = useMemo(() => {
    const ids = visibleSectionIds;
    let winner = ids[0] ?? "composer";
    let winnerRatio = -1;

    for (const id of ids) {
      const ratio = sectionVisibility[id] ?? 0;
      if (ratio > winnerRatio) {
        winnerRatio = ratio;
        winner = id;
      }
    }

    return winner;
  }, [sectionVisibility, visibleSectionIds]);
  const isComposerFocus = activeSectionId === "composer" && isNearTop;
  // Logo is hidden while the composer (first) card is active; shown when scrolled to any entry, or on calendar view
  const showHeaderLogo = currentView === "calendar" || activeSectionId !== "composer";

  const profileDisplayName = profile?.display_name?.trim() ?? "";
  const accountLabel = isAuthenticated
    ? profileDisplayName || session?.user.email || "signed in"
    : "guest mode";
  const profileAvatarUrl = profile?.avatar_url ?? null;
  const profileModalAvatarUrl = profileAvatarDraftUrl
    ? profileAvatarDraftUrl
    : isProfileAvatarRemoved
      ? null
      : profileAvatarUrl;

  const confirmDialogCopy = useMemo(() => {
    switch (confirmDialog.kind) {
      case "delete-draft-photo":
        return {
          title: "Remove draft photo?",
          description: "This photo will be removed from your current draft.",
          confirmLabel: "Remove",
        };
      case "delete-entry":
        return {
          title: "Delete this dump?",
          description: "This will permanently delete the text and all attached photos.",
          confirmLabel: "Delete",
        };
      case "delete-entries":
        return {
          title: `Delete ${confirmDialog.entries.length} dump${confirmDialog.entries.length !== 1 ? "s" : ""}?`,
          description: "These will be permanently deleted along with all attached photos.",
          confirmLabel: "Delete all",
        };
      case "delete-selected-photo":
        return {
          title: "Delete this photo?",
          description: "This photo will be permanently removed from this dump.",
          confirmLabel: "Delete",
        };
      default:
        return {
          title: "",
          description: "",
          confirmLabel: "Delete",
        };
    }
  }, [confirmDialog.kind]);

  const startTextareaResize = useCallback(
    (target: "composer" | "edit", event: ReactMouseEvent<HTMLButtonElement>) => {
      event.preventDefault();

      const startY = event.clientY;
      const startHeight = target === "composer" ? composerInputHeight : editingInputHeight;
      const minHeight = target === "composer" ? 180 : 140;
      const maxHeight = 560;

      const onMove = (moveEvent: MouseEvent) => {
        const deltaY = moveEvent.clientY - startY;
        const nextHeight = Math.max(minHeight, Math.min(maxHeight, startHeight + deltaY));

        if (target === "composer") {
          setComposerInputHeight(nextHeight);
          return;
        }

        setEditingInputHeight(nextHeight);
      };

      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [composerInputHeight, editingInputHeight],
  );

  const setScrollerRef = useCallback((node: HTMLElement | null) => {
    scrollerRef.current = node;
  }, []);

  const setSectionRef = useCallback(
    (sectionId: string) => (node: HTMLElement | null) => {
      if (!node) return;
      node.dataset.sectionId = sectionId;
      if (!(sectionId in sectionVisibilityRef.current)) {
        sectionVisibilityRef.current[sectionId] = sectionId === "composer" ? 1 : 0;
      }
    },
    [],
  );

  const setCardRef = useCallback(
    (sectionId: string) => (node: HTMLElement | null) => {
      if (node) {
        cardNodesRef.current[sectionId] = node;
        return;
      }

      delete cardNodesRef.current[sectionId];
    },
    [],
  );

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
      return "landfill";
    }

    return folders.find((folder) => folder.id === defaultFolderId)?.name ?? "landfill";
  }, [defaultFolderId, folders]);
  const folderNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const folder of folders) {
      map[folder.id] = folder.name;
    }
    return map;
  }, [folders]);

  const persistPendingFlag = useCallback((value: boolean) => {
    if (typeof window === "undefined") return;

    if (value) {
      window.localStorage.setItem(PENDING_STORAGE_KEY, "1");
      return;
    }

    window.localStorage.removeItem(PENDING_STORAGE_KEY);
  }, []);

  const clearProfileAvatarDraft = useCallback(() => {
    setProfileAvatarDraftFile(null);
    setProfileAvatarDraftUrl((previous) => {
      if (previous) {
        URL.revokeObjectURL(previous);
      }
      return null;
    });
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

    const newFolderName = getNextlandfillName(existingFolders.map((folder) => folder.name));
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

  const mapRowsToEntriesWithSignedUrls = useCallback(async (entryRows: EntryRecord[]) => {
    const supabase = supabaseRef.current;
    if (!supabase) {
      return [] as EntryWithPhotos[];
    }

    const allPhotos: EntryPhotoRecord[] = [];
    for (const entry of entryRows) {
      for (const photo of entry.entry_photos ?? []) {
        allPhotos.push(photo);
      }
    }

    const signedUrlMap = new Map<string, string>();
    if (allPhotos.length > 0) {
      const paths = allPhotos.map((photo) => photo.storage_path);
      const { data: signedData, error: signedError } = await supabase
        .storage
        .from(PHOTO_BUCKET)
        .createSignedUrls(paths, 60 * 60);

      if (!signedError && signedData) {
        for (const item of signedData) {
          if (item.signedUrl && !item.error) {
            signedUrlMap.set(item.path ?? "", item.signedUrl);
          }
        }
      }
    }

    return entryRows.map((entry) => {
      const photos = [...(entry.entry_photos ?? [])].sort((a, b) => a.display_order - b.display_order);
      const photosWithUrl: EntryPhotoWithUrl[] = photos.map((photo) => ({
        ...photo,
        signed_url: signedUrlMap.get(photo.storage_path) ?? null,
      }));
      return { ...entry, entry_photos: photosWithUrl };
    });
  }, []);

  const fetchTimelinePage = useCallback(async (userId: string, offset: number) => {
    const supabase = supabaseRef.current;
    if (!supabase) {
      throw new Error("Supabase client is not ready yet.");
    }

    const fetchSize = TIMELINE_PAGE_SIZE + 1;
    const { data, error } = await supabase
      .from("entries")
      .select(ENTRY_QUERY_SELECT)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(offset, offset + fetchSize - 1);

    if (error) {
      throw error;
    }

    const rows = (data ?? []) as EntryRecord[];
    const hasMore = rows.length > TIMELINE_PAGE_SIZE;
    const pageRows = hasMore ? rows.slice(0, TIMELINE_PAGE_SIZE) : rows;
    const pageEntries = await mapRowsToEntriesWithSignedUrls(pageRows);

    return {
      entries: pageEntries,
      nextOffset: offset + pageEntries.length,
      hasMore,
    };
  }, [mapRowsToEntriesWithSignedUrls]);

  const loadInitialTimeline = useCallback(async (userId: string) => {
    setIsLoadingEntries(true);
    setIsLoadingMoreEntries(false);

    try {
      const firstPage = await fetchTimelinePage(userId, 0);
      setEntries(firstPage.entries);
      setTimelineOffset(firstPage.nextOffset);
      setHasMoreEntries(firstPage.hasMore);
      setTimelineNotice(null);
    } catch (error) {
      setTimelineNotice(toErrorMessage(error));
      setEntries([]);
      setTimelineOffset(0);
      setHasMoreEntries(false);
    } finally {
      setIsLoadingEntries(false);
    }
  }, [fetchTimelinePage]);

  const loadMoreTimeline = useCallback(async (userId: string): Promise<boolean> => {
    if (isLoadingEntries || isLoadingMoreEntries || !hasMoreEntries) {
      return false;
    }

    setIsLoadingMoreEntries(true);
    try {
      const nextPage = await fetchTimelinePage(userId, timelineOffset);
      setEntries((previous) => mergeEntriesById(previous, nextPage.entries));
      setTimelineOffset(nextPage.nextOffset);
      setHasMoreEntries(nextPage.hasMore);
      return nextPage.entries.length > 0;
    } catch (error) {
      setTimelineNotice(toErrorMessage(error));
      return false;
    } finally {
      setIsLoadingMoreEntries(false);
    }
  }, [fetchTimelinePage, hasMoreEntries, isLoadingEntries, isLoadingMoreEntries, timelineOffset]);

  const ensureTimelineEntryLoaded = useCallback(async (userId: string, entryId: string): Promise<boolean> => {
    let workingEntries = entries;
    let workingOffset = timelineOffset;
    let workingHasMore = hasMoreEntries;

    if (workingEntries.some((entry) => entry.id === entryId)) {
      return true;
    }

    while (workingHasMore) {
      const nextPage = await fetchTimelinePage(userId, workingOffset);
      workingEntries = mergeEntriesById(workingEntries, nextPage.entries);
      workingOffset = nextPage.nextOffset;
      workingHasMore = nextPage.hasMore;

      setEntries(workingEntries);
      setTimelineOffset(workingOffset);
      setHasMoreEntries(workingHasMore);

      if (workingEntries.some((entry) => entry.id === entryId)) {
        return true;
      }

      if (nextPage.entries.length === 0) {
        break;
      }
    }

    return workingEntries.some((entry) => entry.id === entryId);
  }, [entries, fetchTimelinePage, hasMoreEntries, timelineOffset]);

  const searchEntriesByTerm = useCallback(async (userId: string, term: string): Promise<SearchResultItem[]> => {
    const supabase = supabaseRef.current;
    if (!supabase) {
      return [];
    }

    const query = term.trim();
    if (query.length < MIN_SEARCH_CHARS) {
      return [];
    }

    const { data, error } = await supabase
      .from("entries")
      .select("id, folder_id, body, created_at")
      .eq("user_id", userId)
      .ilike("body", `%${query}%`)
      .order("created_at", { ascending: false })
      .limit(SEARCH_RESULT_LIMIT);

    if (error) {
      throw error;
    }

    return ((data ?? []) as Array<{
      id: string;
      folder_id: string;
      body: string;
      created_at: string;
    }>).map((row) => ({
      ...row,
      match_source: "content",
    }));
  }, []);

  const loadCalendarMonthData = useCallback(async (year: number, month: number): Promise<CalendarMonthData> => {
    const supabase = supabaseRef.current;
    const userId = session?.user.id;
    if (!supabase || !userId) {
      return { entries: [], hasPrev: false, hasNext: false, yearOptions: [new Date().getFullYear()] };
    }

    const { startIso, endIso } = getMonthBoundsUtc(year, month);

    const [monthResult, prevResult, nextResult, yearsResult] = await Promise.all([
      supabase
        .from("entries")
        .select(ENTRY_QUERY_SELECT)
        .eq("user_id", userId)
        .gte("created_at", startIso)
        .lt("created_at", endIso)
        .order("created_at", { ascending: false }),
      supabase
        .from("entries")
        .select("id")
        .eq("user_id", userId)
        .lt("created_at", startIso)
        .order("created_at", { ascending: false })
        .limit(1),
      supabase
        .from("entries")
        .select("id")
        .eq("user_id", userId)
        .gte("created_at", endIso)
        .order("created_at", { ascending: true })
        .limit(1),
      supabase
        .from("entries")
        .select("created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
    ]);

    if (monthResult.error) throw monthResult.error;
    if (prevResult.error) throw prevResult.error;
    if (nextResult.error) throw nextResult.error;
    if (yearsResult.error) throw yearsResult.error;

    const monthRows = (monthResult.data ?? []) as EntryRecord[];
    const monthEntries: EntryWithPhotos[] = monthRows.map((entry) => {
      const photos = [...(entry.entry_photos ?? [])].sort((a, b) => a.display_order - b.display_order);
      const photosWithUrl: EntryPhotoWithUrl[] = photos.map((photo) => ({ ...photo, signed_url: null }));
      return { ...entry, entry_photos: photosWithUrl };
    });

    const yearSet = new Set<number>();
    yearSet.add(new Date().getFullYear());
    yearSet.add(year);
    for (const item of yearsResult.data ?? []) {
      if (item.created_at) {
        yearSet.add(new Date(item.created_at).getFullYear());
      }
    }

    return {
      entries: monthEntries,
      hasPrev: (prevResult.data?.length ?? 0) > 0,
      hasNext: (nextResult.data?.length ?? 0) > 0,
      yearOptions: Array.from(yearSet).sort((a, b) => b - a),
    };
  }, [session?.user.id]);

  const loadProfile = useCallback(async (userId: string) => {
    const supabase = supabaseRef.current;
    if (!supabase) return;

    try {
      const { data: existing, error: readError } = await supabase
        .from("profiles")
        .select("user_id, display_name, avatar_path, created_at, updated_at")
        .eq("user_id", userId)
        .maybeSingle();

      if (readError) {
        throw readError;
      }

      let profileRecord = existing as ProfileRecord | null;

      if (!profileRecord) {
        const { data: created, error: createError } = await supabase
          .from("profiles")
          .insert({ user_id: userId })
          .select("user_id, display_name, avatar_path, created_at, updated_at")
          .single();

        if (createError) {
          throw createError;
        }

        profileRecord = created as ProfileRecord;
      }

      let avatarUrl: string | null = null;
      if (profileRecord.avatar_path) {
        const { data: signedData, error: signedError } = await supabase
          .storage
          .from(PROFILE_BUCKET)
          .createSignedUrl(profileRecord.avatar_path, 60 * 60);

        avatarUrl = signedError ? null : signedData.signedUrl;
      }

      setProfile({
        ...profileRecord,
        avatar_url: avatarUrl,
      });
    } catch (error) {
      setTimelineNotice(toErrorMessage(error));
      setProfile(null);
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
      await loadInitialTimeline(userId);
      setCalendarRefreshToken((value) => value + 1);

      // Pre-seed the new entry's visibility so it renders as spotlightActive
      // immediately instead of starting blurred with spotlightDim
      sectionVisibilityRef.current[entryId] = 1;
      setSectionVisibility({ ...sectionVisibilityRef.current });

      // Scroll to the new card after React has rendered it
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const scroller = scrollerRef.current;
          if (!scroller) return;
          const section = scroller.querySelector<HTMLElement>(`[data-section-id="${entryId}"]`);
          if (section) {
            section.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
      });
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
    loadInitialTimeline,
    session?.user.id,
  ]);

  const removeDraftPhotoNow = useCallback((photoId: string) => {
    setDraftPhotos((previous) => {
      const target = previous.find((photo) => photo.id === photoId);
      if (target) {
        URL.revokeObjectURL(target.preview_url);
      }

      return previous.filter((photo) => photo.id !== photoId);
    });
  }, []);

  const deleteEntryNow = useCallback(
    async (entry: EntryWithPhotos) => {
      const supabase = supabaseRef.current;
      const userId = session?.user.id;
      if (!supabase || !userId) return;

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
          setEditingDateTime("");
        }

        if (selectedPhotoEntryId === entry.id) {
          setSelectedPhotoEntryId(null);
          setSelectedPhotoId(null);
        }

        await loadInitialTimeline(userId);
        setCalendarRefreshToken((value) => value + 1);
      } catch (error) {
        setTimelineNotice(toErrorMessage(error));
      } finally {
        setBusyEntryId(null);
      }
    },
    [editingEntryId, loadInitialTimeline, selectedPhotoEntryId, session?.user.id],
  );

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
        await loadInitialTimeline(userId);
      } catch (error) {
        setTimelineNotice(toErrorMessage(error));
      } finally {
        setBusyEntryId(null);
      }
    },
    [loadInitialTimeline, session?.user.id],
  );

  const closeConfirmDialog = useCallback(() => {
    if (isConfirmBusy) return;
    setConfirmDialog({ kind: "idle" });
  }, [isConfirmBusy]);

  const handleConfirmDialog = useCallback(async () => {
    if (confirmDialog.kind === "idle") return;

    setIsConfirmBusy(true);
    try {
      if (confirmDialog.kind === "delete-draft-photo") {
        removeDraftPhotoNow(confirmDialog.photoId);
      }

      if (confirmDialog.kind === "delete-entry") {
        await deleteEntryNow(confirmDialog.entry);
      }

      if (confirmDialog.kind === "delete-entries") {
        for (const entry of confirmDialog.entries) {
          await deleteEntryNow(entry);
        }
      }

      if (confirmDialog.kind === "delete-selected-photo") {
        await handleRemoveEntryPhoto(confirmDialog.entryId, confirmDialog.photo);
      }

      setConfirmDialog({ kind: "idle" });
    } finally {
      setIsConfirmBusy(false);
    }
  }, [confirmDialog, deleteEntryNow, handleRemoveEntryPhoto, removeDraftPhotoNow]);

  const closeProfileModal = useCallback(() => {
    if (isSavingProfile) return;
    setIsProfileModalOpen(false);
    setProfileNotice(null);
    setProfileDisplayNameDraft("");
    setIsProfileAvatarRemoved(false);
    clearProfileAvatarDraft();
  }, [clearProfileAvatarDraft, isSavingProfile]);

  const openProfileModal = useCallback(() => {
    setIsMenuOpen(false);
    setIsComposerToolsOpen(false);
    setProfileNotice(null);
    setProfileDisplayNameDraft(profile?.display_name ?? "");
    setIsProfileAvatarRemoved(false);
    clearProfileAvatarDraft();
    setIsProfileModalOpen(true);
  }, [clearProfileAvatarDraft, profile?.display_name]);

  const handleProfileAvatarPick = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";

    if (!file) {
      return;
    }

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setProfileNotice("Use JPG, PNG, or WEBP for your profile photo.");
      return;
    }

    if (file.size > MAX_AVATAR_SIZE_BYTES) {
      setProfileNotice(`Profile photo must be under ${MAX_AVATAR_SIZE_MB}MB.`);
      return;
    }

    setProfileNotice(null);
    setIsProfileAvatarRemoved(false);
    setProfileAvatarDraftFile(file);
    setProfileAvatarDraftUrl((previous) => {
      if (previous) {
        URL.revokeObjectURL(previous);
      }
      return URL.createObjectURL(file);
    });
  }, []);

  const handleSaveProfile = useCallback(async () => {
    const supabase = supabaseRef.current;
    const userId = session?.user.id;

    if (!supabase || !userId) {
      return;
    }

    setIsSavingProfile(true);
    setProfileNotice(null);

    const trimmedName = profileDisplayNameDraft.trim();
    const previousAvatarPath = profile?.avatar_path ?? null;
    let nextAvatarPath = previousAvatarPath;
    let uploadedAvatarPath: string | null = null;

    try {
      if (profileAvatarDraftFile) {
        const extension = getAvatarExtension(profileAvatarDraftFile.type);
        const avatarPath = `${userId}/avatar-${Date.now()}.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from(PROFILE_BUCKET)
          .upload(avatarPath, profileAvatarDraftFile, {
            contentType: profileAvatarDraftFile.type,
            upsert: false,
          });

        if (uploadError) {
          const isBucketMissing =
            uploadError.message?.toLowerCase().includes("bucket") ||
            (uploadError as { statusCode?: number }).statusCode === 404;
          if (isBucketMissing) {
            throw new Error(
              `Storage bucket "${PROFILE_BUCKET}" does not exist. Create it in the Supabase dashboard under Storage.`,
            );
          }
          throw uploadError;
        }

        uploadedAvatarPath = avatarPath;
        nextAvatarPath = avatarPath;
      } else if (isProfileAvatarRemoved) {
        nextAvatarPath = null;
      }

      const { error: updateError } = await supabase.from("profiles").upsert(
        {
          user_id: userId,
          display_name: trimmedName.length > 0 ? trimmedName : null,
          avatar_path: nextAvatarPath,
        },
        { onConflict: "user_id" },
      );

      if (updateError) {
        throw updateError;
      }

      if (previousAvatarPath && previousAvatarPath !== nextAvatarPath) {
        await supabase.storage.from(PROFILE_BUCKET).remove([previousAvatarPath]);
      }

      await loadProfile(userId);
      closeProfileModal();
    } catch (error) {
      if (uploadedAvatarPath) {
        await supabase.storage.from(PROFILE_BUCKET).remove([uploadedAvatarPath]);
      }
      setProfileNotice(toErrorMessage(error));
    } finally {
      setIsSavingProfile(false);
    }
  }, [
    closeProfileModal,
    isProfileAvatarRemoved,
    loadProfile,
    profile?.avatar_path,
    profileAvatarDraftFile,
    profileDisplayNameDraft,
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
    return () => {
      if (profileAvatarDraftUrl) {
        URL.revokeObjectURL(profileAvatarDraftUrl);
      }
    };
  }, [profileAvatarDraftUrl]);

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

  useLayoutEffect(() => {
    const resolved = resolveSupabasePublicEnv(supabaseEnvProps);
    setBrowserSupabasePublicConfig(resolved);
  }, [supabaseUrl, supabaseAnonKey]);

  useEffect(() => {
    if (!hasSupabasePublicEnv(supabaseEnvProps)) {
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
  }, [supabaseUrl, supabaseAnonKey]);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) {
      setFolders([]);
      setDefaultFolderId(null);
      setEntries([]);
      setTimelineOffset(0);
      setHasMoreEntries(false);
      setIsLoadingMoreEntries(false);
      setIsComposerToolsOpen(false);
      setProfile(null);
      setIsProfileModalOpen(false);
      setProfileNotice(null);
      setSearchResults([]);
      setSearchTerm("");
      setSearchNotice(null);
      clearProfileAvatarDraft();
      return;
    }

    void (async () => {
      try {
        await ensureDefaultFolder(userId);
        await Promise.all([loadInitialTimeline(userId), loadProfile(userId)]);
      } catch (error) {
        setTimelineNotice(toErrorMessage(error));
      }
    })();
  }, [clearProfileAvatarDraft, ensureDefaultFolder, loadInitialTimeline, loadProfile, session?.user.id]);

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

    const handleOutsideClick = (event: globalThis.MouseEvent | TouchEvent) => {
      if (!menuRef.current) return;

      const target = (event instanceof TouchEvent ? event.touches[0]?.target : event.target) as Node | null;
      if (target && !menuRef.current.contains(target)) {
        setIsMenuOpen(false);
      }
    };

    window.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("touchstart", handleOutsideClick, { passive: true });
    return () => {
      window.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("touchstart", handleOutsideClick);
    };
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isComposerToolsOpen) return;

    const handleOutsideClick = (event: globalThis.MouseEvent | TouchEvent) => {
      if (!composerToolsRef.current) return;
      const target = (event instanceof TouchEvent ? event.touches[0]?.target : event.target) as Node | null;
      if (target && !composerToolsRef.current.contains(target)) {
        setIsComposerToolsOpen(false);
      }
    };

    window.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("touchstart", handleOutsideClick, { passive: true });
    return () => {
      window.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("touchstart", handleOutsideClick);
    };
  }, [isComposerToolsOpen]);

  useEffect(() => {
    if (!editingEntryId) return;

    const handleOutsideUnfocus = (event: globalThis.MouseEvent | TouchEvent) => {
      const target = (
        event instanceof TouchEvent ? event.touches[0]?.target : event.target
      ) as HTMLElement | null;
      if (!target) return;

      if (target.closest("[data-timeline-card='true']")) return;
      if (target.closest("[data-photo-stack-root='true']")) return;
      if (target.closest("[data-photo-overlay='true']")) return;
      if (target.closest("[data-modal-root='true']")) return;

      setEditingEntryId(null);
      setEditingBody("");
      setEditingDateTime("");
    };

    window.addEventListener("mousedown", handleOutsideUnfocus);
    window.addEventListener("touchstart", handleOutsideUnfocus, { passive: true });
    return () => {
      window.removeEventListener("mousedown", handleOutsideUnfocus);
      window.removeEventListener("touchstart", handleOutsideUnfocus);
    };
  }, [editingEntryId]);

  useEffect(() => {
    if (!selectedPhotoEntryId) return;

    if (!selectedPhotoEntry || selectedPhotoEntryPhotos.length === 0) {
      setSelectedPhotoEntryId(null);
      setSelectedPhotoId(null);
      return;
    }

    if (!selectedPhoto || !selectedPhotoId) {
      setSelectedPhotoId(selectedPhotoEntryPhotos[0].id);
    }
  }, [
    selectedPhoto,
    selectedPhotoEntry,
    selectedPhotoEntryId,
    selectedPhotoEntryPhotos,
    selectedPhotoId,
  ]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const nextVisibility: Record<string, number> = {};
    for (const sectionId of visibleSectionIds) {
      nextVisibility[sectionId] =
        sectionVisibilityRef.current[sectionId] ?? (sectionId === "composer" ? 1 : 0);
    }
    sectionVisibilityRef.current = nextVisibility;
    setSectionVisibility({ ...nextVisibility });

    const measureVisibilityNow = () => {
      const rootRect = scroller.getBoundingClientRect();
      const sections = scroller.querySelectorAll<HTMLElement>("[data-section-id]");
      const measured: Record<string, number> = { ...sectionVisibilityRef.current };

      for (const section of sections) {
        const sectionId = section.dataset.sectionId;
        if (!sectionId || !(sectionId in measured)) continue;

        const rect = section.getBoundingClientRect();
        const visibleTop = Math.max(rect.top, rootRect.top);
        const visibleBottom = Math.min(rect.bottom, rootRect.bottom);
        const visibleHeight = Math.max(0, visibleBottom - visibleTop);
        measured[sectionId] = rect.height > 0 ? Math.min(1, visibleHeight / rect.height) : 0;
      }

      sectionVisibilityRef.current = measured;
      setSectionVisibility({ ...measured });
      requestSpotlightUpdateRef.current();
    };

    const thresholds = [0, 0.15, 0.35, 0.5, 0.75, 1];

    let visibilityFlushTimer: ReturnType<typeof setTimeout> | null = null;
    const observer = new IntersectionObserver(
      (entriesFromObserver) => {
        for (const item of entriesFromObserver) {
          const sectionId = (item.target as HTMLElement).dataset.sectionId;
          if (!sectionId || !(sectionId in sectionVisibilityRef.current)) continue;
          sectionVisibilityRef.current[sectionId] = item.intersectionRatio;
        }
        if (!visibilityFlushTimer) {
          visibilityFlushTimer = setTimeout(() => {
            visibilityFlushTimer = null;
            setSectionVisibility({ ...sectionVisibilityRef.current });
          }, 80);
        }
        requestSpotlightUpdateRef.current();
      },
      {
        root: scroller,
        threshold: thresholds,
      },
    );

    const sections = scroller.querySelectorAll("[data-section-id]");
    for (const section of sections) {
      observer.observe(section);
    }

    measureVisibilityNow();
    const frameId = window.requestAnimationFrame(measureVisibilityNow);

    return () => {
      observer.disconnect();
      if (visibilityFlushTimer) clearTimeout(visibilityFlushTimer);
      window.cancelAnimationFrame(frameId);
    };
  }, [visibleSectionIds, visibleSectionIdsKey]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const trigger = loadMoreTriggerRef.current;
    const userId = session?.user.id;

    if (!scroller || !trigger) return;
    if (!userId || currentView !== "timeline") return;
    if (isLoadingEntries || isLoadingMoreEntries || !hasMoreEntries) return;

    const observer = new IntersectionObserver(
      (observerEntries) => {
        const entry = observerEntries[0];
        if (!entry?.isIntersecting) return;

        void loadMoreTimeline(userId);
      },
      {
        root: scroller,
        threshold: 0.1,
        rootMargin: "120px 0px 220px 0px",
      },
    );

    observer.observe(trigger);

    return () => {
      observer.disconnect();
    };
  }, [
    currentView,
    hasMoreEntries,
    isLoadingEntries,
    isLoadingMoreEntries,
    loadMoreTimeline,
    session?.user.id,
  ]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const isTouchDevice = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    if (isTouchDevice) return;

    const onWheel = (event: WheelEvent) => {
      const now = Date.now();
      if (now < wheelLockUntilRef.current) {
        event.preventDefault();
        return;
      }

      if (Math.abs(event.deltaY) >= 48 && event.deltaMode === 0) {
        wheelAccumulatorRef.current = 0;
        return;
      }

      wheelAccumulatorRef.current += event.deltaY;

      if (Math.abs(wheelAccumulatorRef.current) < 80) {
        return;
      }

      event.preventDefault();
      const direction = Math.sign(wheelAccumulatorRef.current) || 1;
      wheelAccumulatorRef.current = 0;
      wheelLockUntilRef.current = now + 800;

      const sections = Array.from(scroller.querySelectorAll<HTMLElement>("[data-section-id]"));
      if (sections.length === 0) return;

      const scrollerRect = scroller.getBoundingClientRect();
      const viewMidY = scrollerRect.top + scroller.clientHeight / 2;

      let closestIdx = 0;
      let closestDist = Infinity;
      sections.forEach((section, i) => {
        const rect = section.getBoundingClientRect();
        const dist = Math.abs(rect.top + rect.height / 2 - viewMidY);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = i;
        }
      });

      const targetIdx = Math.max(0, Math.min(sections.length - 1, closestIdx + direction));
      const targetSection = sections[targetIdx];
      if (targetSection) {
        targetSection.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };

    scroller.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      scroller.removeEventListener("wheel", onWheel);
    };
  }, []);

  useEffect(() => {
    const shell = shellRef.current;
    const scroller = scrollerRef.current;
    if (!shell || !scroller) return;

    const clamp = (value: number, minimum: number, maximum: number) =>
      Math.max(minimum, Math.min(maximum, value));

    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const LERP_SPEED = 0.1;
    const SETTLE_THRESHOLD = 0.5;

    const applySpotToDOM = (x: number, y: number, rx: number, ry: number) => {
      shell.style.setProperty("--spot-x", `${Math.round(x)}px`);
      shell.style.setProperty("--spot-y", `${Math.round(y)}px`);
      shell.style.setProperty("--spot-rx", `${Math.round(rx)}px`);
      shell.style.setProperty("--spot-ry", `${Math.round(ry)}px`);

      for (const node of Object.values(cardNodesRef.current)) {
        if (!node) continue;
        const rect = node.getBoundingClientRect();
        node.style.setProperty("--spot-local-x", `${Math.round(x - rect.left)}px`);
        node.style.setProperty("--spot-local-y", `${Math.round(y - rect.top)}px`);
      }
    };

    const animateSpotlight = () => {
      const cur = spotCurrentRef.current;
      const tgt = spotTargetRef.current;

      cur.x = lerp(cur.x, tgt.x, LERP_SPEED);
      cur.y = lerp(cur.y, tgt.y, LERP_SPEED);
      cur.rx = lerp(cur.rx, tgt.rx, LERP_SPEED);
      cur.ry = lerp(cur.ry, tgt.ry, LERP_SPEED);

      applySpotToDOM(cur.x, cur.y, cur.rx, cur.ry);

      const settled =
        Math.abs(cur.x - tgt.x) < SETTLE_THRESHOLD &&
        Math.abs(cur.y - tgt.y) < SETTLE_THRESHOLD &&
        Math.abs(cur.rx - tgt.rx) < SETTLE_THRESHOLD &&
        Math.abs(cur.ry - tgt.ry) < SETTLE_THRESHOLD;

      if (!settled) {
        spotlightAnimFrameRef.current = window.requestAnimationFrame(animateSpotlight);
      } else {
        spotlightAnimFrameRef.current = null;
      }
    };

    const startAnimationIfNeeded = () => {
      if (spotlightAnimFrameRef.current === null) {
        spotlightAnimFrameRef.current = window.requestAnimationFrame(animateSpotlight);
      }
    };

    const updateSpotlight = () => {
      const sectionIds = ["composer", ...visibleEntries.map((entry) => entry.id)];
      const cards = sectionIds
        .map((id) => {
          const node = cardNodesRef.current[id];
          return node ? { id, node } : null;
        })
        .filter((item): item is { id: string; node: HTMLElement } => Boolean(item));

      if (cards.length === 0) return;

      const viewH = window.innerHeight;
      const viewW = window.innerWidth;
      const viewCenterY = viewH * 0.5;

      const measured = cards.map(({ id, node }) => {
        const rect = node.getBoundingClientRect();
        const cardCenterY = rect.top + rect.height / 2;
        return { id, node, rect, dist: Math.abs(cardCenterY - viewCenterY) };
      });
      measured.sort((a, b) => a.dist - b.dist);

      const a = measured[0];
      if (!a) return;
      const targetX = a.rect.left + a.rect.width / 2;
      const targetY = a.rect.top + a.rect.height / 2;
      const targetRx = clamp(a.rect.width * 0.56 + 200, 330, viewW * 0.44 + 50);
      const targetRy = clamp(a.rect.height * 0.7 + 100, 260, viewH * 0.44 + 50);

      spotTargetRef.current = { x: targetX, y: targetY, rx: targetRx, ry: targetRy };

      if (!spotCurrentRef.current.initialized) {
        spotCurrentRef.current = { x: targetX, y: targetY, rx: targetRx, ry: targetRy, initialized: true };
        applySpotToDOM(targetX, targetY, targetRx, targetRy);
      } else {
        startAnimationIfNeeded();
      }
    };

    const requestSpotlightUpdate = () => {
      if (spotlightFrameRef.current !== null) return;

      spotlightFrameRef.current = window.requestAnimationFrame(() => {
        spotlightFrameRef.current = null;
        updateSpotlight();
      });
    };

    requestSpotlightUpdateRef.current = requestSpotlightUpdate;
    requestSpotlightUpdate();

    scroller.addEventListener("scroll", requestSpotlightUpdate, { passive: true });
    window.addEventListener("resize", requestSpotlightUpdate);

    return () => {
      scroller.removeEventListener("scroll", requestSpotlightUpdate);
      window.removeEventListener("resize", requestSpotlightUpdate);
      requestSpotlightUpdateRef.current = () => { };
      if (spotlightFrameRef.current !== null) {
        window.cancelAnimationFrame(spotlightFrameRef.current);
        spotlightFrameRef.current = null;
      }
      if (spotlightAnimFrameRef.current !== null) {
        window.cancelAnimationFrame(spotlightAnimFrameRef.current);
        spotlightAnimFrameRef.current = null;
      }
    };
  }, [visibleEntries]);

  useEffect(() => {
    requestSpotlightUpdateRef.current();
  }, [sectionVisibility, visibleEntries.length]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const onScroll = () => {
      const scrollTop = scroller.scrollTop;
      setIsNearTop(scrollTop < 64);
      requestSpotlightUpdateRef.current();
    };

    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
    };
  }, []);

  const handleTrySubmit = useCallback(async () => {
    setIsComposerToolsOpen(false);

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
      setIsComposerToolsOpen(false);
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

  const handleEmailPasswordSignIn = useCallback(async () => {
    const supabase = supabaseRef.current;
    if (!supabase) return;

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setAuthNotice("Enter your email.");
      return;
    }

    if (!password) {
      setAuthNotice("Enter your password.");
      return;
    }

    setIsAuthBusy(true);
    setAuthNotice(null);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        throw error;
      }

      setAuthNotice("Signed in.");
    } catch (error) {
      setAuthNotice(toErrorMessage(error));
    } finally {
      setIsAuthBusy(false);
    }
  }, [email, password]);

  const handleEmailPasswordSignUp = useCallback(async () => {
    const supabase = supabaseRef.current;
    if (!supabase) return;

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setAuthNotice("Enter your email.");
      return;
    }

    if (password.length < 6) {
      setAuthNotice("Use a password with at least 6 characters.");
      return;
    }

    setIsAuthBusy(true);
    setAuthNotice(null);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
      });

      if (error) {
        throw error;
      }

      if (data.session) {
        setAuthNotice("Account created and signed in.");
      } else {
        setAuthNotice("Account created. Confirm your email if required, then sign in.");
      }
    } catch (error) {
      setAuthNotice(toErrorMessage(error));
    } finally {
      setIsAuthBusy(false);
    }
  }, [email, password]);

  const closeAuthModal = useCallback(() => {
    setIsAuthModalOpen(false);
    setAuthNotice(null);
    setEmail("");
    setPassword("");
    clearPendingSubmit();
  }, [clearPendingSubmit]);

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

    if (!editingDateTime) {
      setTimelineNotice("Pick a date for this dump.");
      return;
    }

    const [yyyy, mm, dd] = editingDateTime.split("-").map(Number);
    const createdAt = new Date(Date.UTC(yyyy, mm - 1, dd, 12, 0, 0));
    if (Number.isNaN(createdAt.valueOf())) {
      setTimelineNotice("Invalid date.");
      return;
    }

    setIsSavingEdit(true);

    try {
      const { error } = await supabase
        .from("entries")
        .update({
          body,
          created_at: createdAt.toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", editingEntryId)
        .eq("user_id", userId);

      if (error) {
        throw error;
      }

      setEditingEntryId(null);
      setEditingBody("");
      setEditingDateTime("");
      await loadInitialTimeline(userId);
      setCalendarRefreshToken((value) => value + 1);
    } catch (error) {
      setTimelineNotice(toErrorMessage(error));
    } finally {
      setIsSavingEdit(false);
    }
  }, [editingBody, editingDateTime, editingEntryId, loadInitialTimeline, session?.user.id]);

  const openPhotoPanel = useCallback((entryId: string, photoId: string) => {
    setSelectedPhotoEntryId(entryId);
    setSelectedPhotoId(photoId);
  }, []);

  const closePhotoPanel = useCallback(() => {
    setSelectedPhotoEntryId(null);
    setSelectedPhotoId(null);
  }, []);

  useEffect(() => {
    if (!selectedPhotoEntryId) return;

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (confirmDialog.kind !== "idle") return;
      event.preventDefault();
      closePhotoPanel();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closePhotoPanel, confirmDialog.kind, selectedPhotoEntryId]);

  const showPrevPhoto = useCallback(() => {
    if (selectedPhotoIndex <= 0) return;
    const previous = selectedPhotoEntryPhotos[selectedPhotoIndex - 1];
    if (!previous) return;

    setSelectedPhotoId(previous.id);
  }, [selectedPhotoEntryPhotos, selectedPhotoIndex]);

  const showNextPhoto = useCallback(() => {
    if (selectedPhotoIndex < 0 || selectedPhotoIndex >= selectedPhotoEntryPhotos.length - 1) return;
    const next = selectedPhotoEntryPhotos[selectedPhotoIndex + 1];
    if (!next) return;

    setSelectedPhotoId(next.id);
  }, [selectedPhotoEntryPhotos, selectedPhotoIndex]);

  const openSearchModal = useCallback(() => {
    setIsMenuOpen(false);
    setIsSearchModalOpen(true);
  }, []);

  const closeSearchModal = useCallback(() => {
    setIsSearchModalOpen(false);
    setSearchTerm("");
    setSearchResults([]);
    setSearchNotice(null);
    setIsSearching(false);
    searchRequestIdRef.current += 1;
  }, []);

  const focusTimelineEntry = useCallback(async (entryId: string) => {
    const userId = session?.user.id;
    if (!userId) return;

    setCurrentView("timeline");
    const isLoaded = await ensureTimelineEntryLoaded(userId, entryId);

    requestAnimationFrame(() => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const section = scroller.querySelector<HTMLElement>(`[data-section-id="${entryId}"]`);
      if (section) {
        section.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (!isLoaded) {
        setTimelineNotice("Could not locate that dump in timeline.");
      }
    });
  }, [ensureTimelineEntryLoaded, session?.user.id]);

  const handleSelectSearchResult = useCallback((entryId: string) => {
    closeSearchModal();
    void focusTimelineEntry(entryId);
  }, [closeSearchModal, focusTimelineEntry]);

  useEffect(() => {
    if (!isSearchModalOpen) return;
    const frameId = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [isSearchModalOpen]);

  useEffect(() => {
    const onGlobalKeyDown = (event: globalThis.KeyboardEvent) => {
      const isK = event.key.toLowerCase() === "k";
      if ((event.metaKey || event.ctrlKey) && isK) {
        event.preventDefault();
        openSearchModal();
        return;
      }

      if (event.key === "Escape" && isSearchModalOpen) {
        event.preventDefault();
        closeSearchModal();
      }
    };

    window.addEventListener("keydown", onGlobalKeyDown);
    return () => {
      window.removeEventListener("keydown", onGlobalKeyDown);
    };
  }, [closeSearchModal, isSearchModalOpen, openSearchModal]);

  useEffect(() => {
    const userId = session?.user.id;
    if (!isSearchModalOpen) {
      return;
    }

    if (!userId) {
      setSearchResults([]);
      setSearchNotice("Sign in to search saved dumps.");
      setIsSearching(false);
      return;
    }

    const query = searchTerm.trim();
    if (query.length < MIN_SEARCH_CHARS) {
      setSearchResults([]);
      setSearchNotice(null);
      setIsSearching(false);
      searchRequestIdRef.current += 1;
      return;
    }

    const requestId = ++searchRequestIdRef.current;
    setIsSearching(true);
    setSearchNotice(null);

    const timerId = window.setTimeout(() => {
      void (async () => {
        try {
          const results = await searchEntriesByTerm(userId, query);
          if (requestId !== searchRequestIdRef.current) return;
          setSearchResults(results);
          setSearchNotice(results.length === 0 ? "No matching dumps yet." : null);
        } catch (error) {
          if (requestId !== searchRequestIdRef.current) return;
          setSearchResults([]);
          setSearchNotice(toErrorMessage(error));
        } finally {
          if (requestId === searchRequestIdRef.current) {
            setIsSearching(false);
          }
        }
      })();
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [isSearchModalOpen, searchEntriesByTerm, searchTerm, session?.user.id]);

  const handleSignOut = useCallback(async () => {
    const supabase = supabaseRef.current;
    if (!supabase) return;

    const { error } = await supabase.auth.signOut();
    if (error) {
      setTimelineNotice(toErrorMessage(error));
      return;
    }

    setIsMenuOpen(false);
    setIsComposerToolsOpen(false);
    closeSearchModal();
    setEditingEntryId(null);
    setEditingBody("");
    setEditingDateTime("");
    setProfile(null);
    setIsProfileModalOpen(false);
    setProfileNotice(null);
    clearProfileAvatarDraft();
    closePhotoPanel();
  }, [clearProfileAvatarDraft, closePhotoPanel, closeSearchModal]);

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
    <div ref={shellRef} className={clsx(styles.shell, isComposerFocus && styles.composerFocus)}>
      <div className={styles.lavaBackdrop} />
      <div className={styles.texture} />
      <div className={styles.theaterMask} />

      <header className={styles.topBar}>
        <div className={styles.accountState}>
          <span
            className={clsx(styles.accountAvatar, !profileAvatarUrl && styles.accountAvatarFallback)}
            aria-hidden="true"
          >
            {profileAvatarUrl ? <img src={profileAvatarUrl} alt="Profile" loading="lazy" decoding="async" /> : null}
          </span>
          <span className={styles.accountIdentity}>{accountLabel}</span>
        </div>
        <button
          type="button"
          className={clsx(styles.topLogo, showHeaderLogo && styles.topLogoVisible)}
          onClick={() => scrollerRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Back to top"
        >
          dumpster.
        </button>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.searchTrigger}
            onClick={openSearchModal}
            aria-label="Search dumps"
            title="Search (Cmd/Ctrl + K)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          </button>
          <div ref={menuRef} className={styles.menuRoot}>
            <button
              type="button"
              className={styles.menuButton}
              onClick={() => setIsMenuOpen((open) => !open)}
              aria-expanded={isMenuOpen}
              aria-label="Open menu"
            >
              <span className={styles.menuLine} />
              <span className={styles.menuLine} />
              <span className={styles.menuLine} />
            </button>
            {isMenuOpen ? (
              <div className={styles.menuPanel}>
                <button
                  type="button"
                  className={clsx(styles.menuItem, currentView === "timeline" && styles.activeMenuItem)}
                  onClick={() => { setCurrentView("timeline"); setIsMenuOpen(false); }}
                >
                  Timeline
                </button>
                <button
                  type="button"
                  className={clsx(styles.menuItem, currentView === "calendar" && styles.activeMenuItem)}
                  onClick={() => { setCurrentView("calendar"); setIsMenuOpen(false); }}
                >
                  Calendar
                </button>
                <div className={styles.menuDivider} />
                <button
                  type="button"
                  className={styles.menuItem}
                  disabled={!isAuthenticated}
                  onClick={openProfileModal}
                >
                  Profile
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
        </div>
      </header>

      <main ref={setScrollerRef} className={styles.snapScroller}>
        <section
          ref={setSectionRef("composer")}
          data-section-id="composer"
          className={clsx(
            styles.snapSection,
            activeSectionId === "composer" ? styles.spotlightActive : styles.spotlightDim,
          )}
        >
          <div className={styles.sectionInner}>
            <div className={clsx(styles.titleBlock, showHeaderLogo && styles.titleBlockScrolled)}>
              <h1>dumpster.</h1>
              <p>
                dump your ideas, thoughts, or journal.
                <br />
                write it, add photos, get it out.
              </p>
            </div>

            <div className={styles.composerWrap}>
              <div className={clsx(styles.timelineRail, styles.composerRail)} aria-hidden="true">
                <span className={clsx(styles.railSegment, styles.railTop, styles.railTopHidden)} />
                <span className={clsx(styles.railSegment, styles.railMiddle)} />
                <span className={clsx(styles.railSegment, styles.railBottom)} />
              </div>
              <article ref={setCardRef("composer")} className={styles.card}>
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
                  onClick={() => {
                    if (!startupAudio) return;
                    startupAudio.currentTime = 0;
                    startupAudio.play().catch(() => { });
                  }}
                  style={{ height: `${composerInputHeight}px` }}
                  rows={6}
                />
                <button
                  type="button"
                  className={styles.resizeDivider}
                  onMouseDown={(event) => startTextareaResize("composer", event)}
                  aria-label="Resize dump input"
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
                    <div ref={composerToolsRef} className={styles.pinMenu}>
                      <button
                        type="button"
                        className={styles.pinButton}
                        onClick={() => setIsComposerToolsOpen((value) => !value)}
                        aria-expanded={isComposerToolsOpen}
                        aria-label="Open quick tools"
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" /></svg>
                      </button>

                      {isComposerToolsOpen ? (
                        <div className={styles.pinPanel}>
                          <button
                            type="button"
                            className={styles.pinPanelItem}
                            onClick={() => {
                              setIsComposerToolsOpen(false);
                              fileInputRef.current?.click();
                            }}
                            disabled={!isAuthenticated}
                            title={
                              isAuthenticated
                                ? "Attach photos"
                                : "Create an account to attach photos and sketches."
                            }
                          >
                            Attach photo
                          </button>
                          <button
                            type="button"
                            className={styles.pinPanelItem}
                            disabled
                            title="Sketching is coming soon. Account required."
                          >
                            Sketch (soon)
                          </button>
                        </div>
                      ) : null}
                    </div>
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
                  onRemovePhoto={(photoId) => {
                    setConfirmDialog({ kind: "delete-draft-photo", photoId });
                  }}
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
          <section className={styles.snapSection} data-section-id="loading">
            <div className={styles.emptyState}>loading your timeline...</div>
          </section>
        ) : null}

        {!isLoadingEntries && entries.length === 0 ? (
          <section className={styles.snapSection} data-section-id="empty">
            <button
              type="button"
              className={styles.emptyState}
              onClick={() => {
                scrollerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                setTimeout(() => {
                  document.getElementById("dumpster-composer")?.focus();
                }, 400);
              }}
            >
              your timeline is empty. first dump starts it.
            </button>
          </section>
        ) : null}

        {visibleEntries.map((entry) => {
          const isEditing = editingEntryId === entry.id;
          const visibility = sectionVisibility[entry.id] ?? 0;
          const revealRatio = Math.max(0.08, Math.min(1, (visibility - 0.05) / 0.75));
          const entryFolderName = folders.find((folder) => folder.id === entry.folder_id)?.name ?? "landfill";
          const revealStyle = {
            "--reveal": `${revealRatio}`,
          } as CSSProperties;
          const stackPhotos: StackPhoto[] = entry.entry_photos
            .filter((photo) => photo.signed_url)
            .map((photo, index) => ({
              id: photo.id,
              src: photo.signed_url as string,
              alt: `Entry photo ${index + 1}`,
            }));

          return (
            <section
              key={entry.id}
              ref={setSectionRef(entry.id)}
              data-section-id={entry.id}
              className={clsx(
                styles.snapSection,
                activeSectionId === entry.id ? styles.spotlightActive : styles.spotlightDim,
              )}
            >
              <div className={styles.timelineWrap} style={revealStyle}>
                <div className={styles.timelineRail} aria-hidden="true">
                  <span className={clsx(styles.railSegment, styles.railTop)} />
                  <span className={clsx(styles.railSegment, styles.railMiddle)} />
                  <span className={clsx(styles.railSegment, styles.railBottom)} />
                </div>
                <div className={styles.lineDate}>{formatDate(entry.created_at)}</div>
                <article
                  ref={setCardRef(entry.id)}
                  className={clsx(styles.card, styles.timelineCard)}
                  data-timeline-card="true"
                  onClick={() => {
                    if (!isEditing) {
                      setEditingEntryId(entry.id);
                      setEditingBody(entry.body);
                      setEditingDateTime(toLocalDateInputValue(entry.created_at));
                      setEditingInputHeight(206);
                    }
                  }}
                >
                  {isEditing ? (
                    <>
                      <div className={styles.editMetaRow}>
                        <label htmlFor={`edit-date-${entry.id}`} className={styles.dateLabel}>
                          date
                        </label>
                        <input
                          id={`edit-date-${entry.id}`}
                          type="date"
                          className={styles.dateInput}
                          value={editingDateTime}
                          onChange={(event) => setEditingDateTime(event.target.value)}
                          onClick={(event) => event.stopPropagation()}
                        />
                      </div>
                      <textarea
                        className={clsx(styles.textarea, styles.editTextarea)}
                        value={editingBody}
                        onChange={(event) => setEditingBody(event.target.value)}
                        style={{ height: `${editingInputHeight}px` }}
                        rows={5}
                        onClick={(event) => event.stopPropagation()}
                      />
                      <button
                        type="button"
                        className={styles.resizeDivider}
                        onMouseDown={(event) => {
                          event.stopPropagation();
                          startTextareaResize("edit", event);
                        }}
                        aria-label="Resize card input"
                      />
                    </>
                  ) : (
                    <p className={styles.entryBody}>{entry.body}</p>
                  )}

                  <div className={styles.timelineActions}>
                    <span className={styles.folderBadge}>{entryFolderName}</span>
                    {isEditing ? (
                      <button
                        type="button"
                        className={styles.submitButton}
                        onClick={(event) => {
                          event.stopPropagation();
                          void handleSaveEdit();
                        }}
                        disabled={isSavingEdit}
                      >
                        {isSavingEdit ? "dumping..." : "dump it."}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={styles.dangerButton}
                        onClick={(event) => {
                          event.stopPropagation();
                          setConfirmDialog({ kind: "delete-entry", entry });
                        }}
                        disabled={busyEntryId === entry.id}
                      >
                        delete
                      </button>
                    )}
                  </div>
                </article>

                <span className={styles.folderBadgeMobile}>{entryFolderName}</span>

                {stackPhotos.length > 0 ? (
                  <PhotoStack
                    photos={stackPhotos}
                    className={styles.timelineStack}
                    onSelectPhoto={(photoId) => {
                      openPhotoPanel(entry.id, photoId);
                    }}
                    disabled={busyEntryId === entry.id}
                  />
                ) : null}
              </div>
            </section>
          );
        })}

        {!isLoadingEntries && (hasMoreEntries || isLoadingMoreEntries) ? (
          <section className={styles.loadMoreSection}>
            <div ref={loadMoreTriggerRef} className={styles.loadMoreTrigger} />
            <p className={styles.loadingMoreLabel}>
              {isLoadingMoreEntries ? "loading more dumps..." : "scroll for more dumps"}
            </p>
          </section>
        ) : null}

        {visibleEntries.length > 0 ? <section className={styles.endSpacer} /> : null}
      </main>

      {currentView === "calendar" && (
        <CalendarView
          folders={folders}
          loadMonthData={loadCalendarMonthData}
          refreshToken={calendarRefreshToken}
          onClose={() => setCurrentView("timeline")}
          onDeleteEntry={(entry: EntryWithPhotos) => setConfirmDialog({ kind: "delete-entry", entry })}
          onDeleteEntries={(entriesToDelete: EntryWithPhotos[]) => setConfirmDialog({ kind: "delete-entries", entries: entriesToDelete })}
          onSelectEntry={(entryId: string) => {
            void focusTimelineEntry(entryId);
          }}
        />
      )}

      {isSearchModalOpen ? (
        <div
          className={styles.modalBackdrop}
          data-modal-root="true"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeSearchModal();
            }
          }}
        >
          <section className={clsx(styles.modalCard, styles.searchCard)}>
            <div className={styles.searchHeader}>
              <h2>search dumps</h2>
              <button type="button" className={styles.modalClose} onClick={closeSearchModal}>
                close
              </button>
            </div>
            <input
              ref={searchInputRef}
              type="text"
              className={styles.searchInput}
              placeholder="Type to search content..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
            <p className={styles.searchHint}>searching content now. tags coming soon.</p>

            {isSearching ? (
              <p className={styles.searchEmpty}>searching...</p>
            ) : searchNotice ? (
              <p className={styles.searchEmpty}>{searchNotice}</p>
            ) : searchTerm.trim().length < MIN_SEARCH_CHARS ? (
              <p className={styles.searchEmpty}>Type at least {MIN_SEARCH_CHARS} characters.</p>
            ) : (
              <div className={styles.searchResults}>
                {searchResults.map((result) => (
                  <button
                    key={result.id}
                    type="button"
                    className={styles.searchResultItem}
                    onClick={() => {
                      handleSelectSearchResult(result.id);
                    }}
                  >
                    <span className={styles.searchResultDate}>{formatDate(result.created_at)}</span>
                    <span className={styles.searchResultBody}>
                      {result.body.length > 180 ? `${result.body.slice(0, 180)}...` : result.body}
                    </span>
                    <span className={styles.searchResultMeta}>
                      {folderNameMap[result.folder_id] ?? "landfill"} · {result.match_source}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {selectedPhotoEntry && selectedPhoto ? (
        <div
          className={styles.photoOverlay}
          data-photo-overlay="true"
          onClick={closePhotoPanel}
          onTouchStart={(e) => {
            const container = e.currentTarget.querySelector<HTMLDivElement>("[data-photo-swipe-root]");
            if (!container || e.touches.length !== 1) return;
            container.dataset.swipeX = String(e.touches[0].clientX);
            container.dataset.swipeY = String(e.touches[0].clientY);
          }}
          onTouchEnd={(e) => {
            const container = e.currentTarget.querySelector<HTMLDivElement>("[data-photo-swipe-root]");
            if (!container) return;
            const startX = parseFloat(container.dataset.swipeX ?? "0");
            const startY = parseFloat(container.dataset.swipeY ?? "0");
            container.dataset.swipeX = "";
            container.dataset.swipeY = "";
            if (!startX) return;
            const endX = e.changedTouches[0]?.clientX ?? startX;
            const endY = e.changedTouches[0]?.clientY ?? startY;
            const deltaX = startX - endX;
            const deltaY = Math.abs(startY - endY);
            if (deltaY > Math.abs(deltaX)) return;
            if (Math.abs(deltaX) < 50) return;
            if (deltaX > 0) showNextPhoto();
            else showPrevPhoto();
          }}
        >
          {/* Close button */}
          <button
            type="button"
            className={styles.photoClose}
            onClick={(e) => { e.stopPropagation(); closePhotoPanel(); }}
            aria-label="Close"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>

          {/* Photo counter */}
          {selectedPhotoEntryPhotos.length > 1 && (
            <span className={styles.photoCounter}>
              {selectedPhotoIndex + 1} / {selectedPhotoEntryPhotos.length}
            </span>
          )}

          {/* Left arrow */}
          {selectedPhotoEntryPhotos.length > 1 && (
            <button
              type="button"
              className={clsx(styles.photoNav, styles.photoNavLeft)}
              onClick={(e) => { e.stopPropagation(); showPrevPhoto(); }}
              disabled={selectedPhotoIndex <= 0}
              aria-label="Previous photo"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
          )}

          {/* Photo itself */}
          <div data-photo-swipe-root className={styles.photoZoomWrap} onClick={(e) => e.stopPropagation()}>
            <img
              key={selectedPhoto.id}
              src={selectedPhoto.signed_url ?? ""}
              alt="Selected dump photo"
              className={styles.photoImage}
              draggable={false}
              decoding="async"
            />
          </div>

          {/* Right arrow */}
          {selectedPhotoEntryPhotos.length > 1 && (
            <button
              type="button"
              className={clsx(styles.photoNav, styles.photoNavRight)}
              onClick={(e) => { e.stopPropagation(); showNextPhoto(); }}
              disabled={selectedPhotoIndex >= selectedPhotoEntryPhotos.length - 1}
              aria-label="Next photo"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
            </button>
          )}

          {/* Bottom-right minimal actions: download + delete */}
          <div className={styles.photoActions} onClick={(e) => e.stopPropagation()}>
            <a
              href={selectedPhoto.signed_url ?? "#"}
              download={getStorageFileName(selectedPhoto.storage_path)}
              className={styles.photoActionButton}
              target="_blank"
              rel="noopener noreferrer"
              title="Download"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
            </a>
            <button
              type="button"
              className={clsx(styles.photoActionButton, styles.photoActionDanger)}
              onClick={() => {
                setConfirmDialog({
                  kind: "delete-selected-photo",
                  entryId: selectedPhotoEntry.id,
                  photo: selectedPhoto,
                });
              }}
              title="Delete"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4h6v2" /></svg>
            </button>
          </div>
        </div>
      ) : null}

      {isProfileModalOpen ? (
        <div
          className={styles.modalBackdrop}
          data-modal-root="true"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeProfileModal();
            }
          }}
        >
          <div className={clsx(styles.modalCard, styles.profileCard)}>
            <h2>profile</h2>

            <div className={styles.profileAvatarRow}>
              <span
                className={clsx(styles.profileAvatarPreview, !profileModalAvatarUrl && styles.accountAvatarFallback)}
                aria-hidden="true"
              >
                {profileModalAvatarUrl ? <img src={profileModalAvatarUrl} alt="Profile preview" loading="lazy" decoding="async" /> : null}
              </span>
              <div className={styles.profileAvatarActions}>
                <input
                  ref={profileInputRef}
                  className={styles.hiddenInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleProfileAvatarPick}
                />
                <button
                  type="button"
                  className={styles.ghostButton}
                  onClick={() => profileInputRef.current?.click()}
                  disabled={isSavingProfile}
                >
                  upload photo
                </button>
                <button
                  type="button"
                  className={styles.ghostButton}
                  disabled={isSavingProfile || (!profileModalAvatarUrl && !profileAvatarDraftFile)}
                  onClick={() => {
                    setProfileNotice(null);
                    setIsProfileAvatarRemoved(true);
                    clearProfileAvatarDraft();
                  }}
                >
                  remove photo
                </button>
              </div>
            </div>

            <label className={styles.fieldLabel} htmlFor="profile-display-name">
              username
            </label>
            <input
              id="profile-display-name"
              type="text"
              className={styles.emailInput}
              placeholder="your name"
              value={profileDisplayNameDraft}
              onChange={(event) => setProfileDisplayNameDraft(event.target.value)}
              disabled={isSavingProfile}
            />

            <label className={styles.fieldLabel} htmlFor="profile-email">
              email
            </label>
            <input
              id="profile-email"
              type="email"
              className={clsx(styles.emailInput, styles.readOnlyInput)}
              value={session?.user.email ?? ""}
              readOnly
            />

            <p className={styles.helperText}>
              Profile photo supports JPG, PNG, WEBP up to {MAX_AVATAR_SIZE_MB}MB.
            </p>

            {profileNotice ? <p className={styles.notice}>{profileNotice}</p> : null}

            <div className={styles.authActions}>
              <button
                type="button"
                className={styles.ghostButton}
                onClick={closeProfileModal}
                disabled={isSavingProfile}
              >
                cancel
              </button>
              <button
                type="button"
                className={clsx(styles.submitButton, styles.authPrimary)}
                onClick={() => {
                  void handleSaveProfile();
                }}
                disabled={isSavingProfile}
              >
                {isSavingProfile ? "saving..." : "save profile"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {isAuthModalOpen ? (
        <div className={styles.modalBackdrop} data-modal-root="true" onClick={(e) => { if (e.target === e.currentTarget) closeAuthModal(); }}>
          <div className={styles.modalCard}>
            <button type="button" className={styles.authClose} onClick={closeAuthModal} aria-label="Close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
            </button>
            <h2>sign up to save this dump</h2>
            <p>
              your text is still here. create an account and we&apos;ll save it right away.
            </p>
            <button
              type="button"
              className={clsx(styles.submitButton, styles.oauthButton)}
              onClick={() => {
                void handleGoogleSignIn();
              }}
              disabled={isAuthBusy}
            >
              continue with google
            </button>

            <div className={styles.authDivider}>or email + password</div>

            <div className={styles.emailRow}>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className={styles.emailInput}
                disabled={isAuthBusy}
              />
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="password"
                className={styles.emailInput}
                disabled={isAuthBusy}
              />
            </div>

            <div className={styles.authActions}>
              <button
                type="button"
                className={clsx(styles.submitButton, styles.authPrimary)}
                onClick={() => {
                  void handleEmailPasswordSignUp();
                }}
                disabled={isAuthBusy}
              >
                create account
              </button>
              <button
                type="button"
                className={styles.ghostButton}
                onClick={() => {
                  void handleEmailPasswordSignIn();
                }}
                disabled={isAuthBusy}
              >
                sign in
              </button>
            </div>

            {authNotice ? <p className={styles.notice}>{authNotice}</p> : null}
          </div>
        </div>
      ) : null}

      {confirmDialog.kind !== "idle" ? (
        <div
          className={styles.modalBackdrop}
          data-modal-root="true"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeConfirmDialog();
            }
          }}
        >
          <section className={styles.confirmCard}>
            <h2>{confirmDialogCopy.title}</h2>
            <p>{confirmDialogCopy.description}</p>
            <div className={styles.confirmActions}>
              <button
                type="button"
                className={styles.ghostButton}
                onClick={closeConfirmDialog}
                disabled={isConfirmBusy}
              >
                cancel
              </button>
              <button
                type="button"
                className={styles.dangerButton}
                onClick={() => {
                  void handleConfirmDialog();
                }}
                disabled={isConfirmBusy}
              >
                {isConfirmBusy ? "working..." : confirmDialogCopy.confirmLabel}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
