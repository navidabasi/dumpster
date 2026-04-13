export type FolderRecord = {
  id: string;
  name: string;
  is_default: boolean;
  created_at: string;
};

export type EntryPhotoRecord = {
  id: string;
  entry_id: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  display_order: number;
  created_at: string;
};

export type EntryRecord = {
  id: string;
  folder_id: string;
  body: string;
  created_at: string;
  updated_at: string;
  entry_photos: EntryPhotoRecord[] | null;
};

export type EntryPhotoWithUrl = EntryPhotoRecord & {
  signed_url: string | null;
};

export type EntryWithPhotos = Omit<EntryRecord, "entry_photos"> & {
  entry_photos: EntryPhotoWithUrl[];
};

export type SearchResultItem = {
  id: string;
  folder_id: string;
  body: string;
  created_at: string;
  match_source: "content" | "tag";
};

export type CalendarMonthData = {
  entries: EntryWithPhotos[];
  hasPrev: boolean;
  hasNext: boolean;
  yearOptions: number[];
};

export type ProfileRecord = {
  user_id: string;
  display_name: string | null;
  avatar_path: string | null;
  created_at: string;
  updated_at: string;
};

export type ProfileWithAvatar = ProfileRecord & {
  avatar_url: string | null;
};

export type DraftPhoto = {
  id: string;
  file: File;
  preview_url: string;
};
