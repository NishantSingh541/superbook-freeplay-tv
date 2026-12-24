/**
 * UC-D-02: what Today's Lesson shows for one school type when the site can't
 * be reached. Pure (no React Native), tested with node.
 *
 * The site's rule is that a lesson stays current until the next one in its
 * school type takes over. Offline we follow it with what this TV has:
 * - the last /today answer saved for this type, and
 * - scheduled downloads for this type dated today or earlier.
 * The newest of those wins, so a lesson scheduled for today that was
 * downloaded ahead of time takes over from yesterday's saved answer, and the
 * same lesson scheduled on two dates (Dec 24 and Dec 25) is found on either.
 */

interface MinimalFile {
  id?: string;
  name?: string;
  url?: string;
  seconds?: number;
  fileType?: string;
  loop?: boolean;
  loopVideo?: boolean;
  image?: string;
}

export interface OfflineDownload {
  downloadKey: string;
  source: string;
  title?: string;
  image?: string;
  category?: number | null;
  scheduledDate?: string;
  messageFiles: MinimalFile[];
}

export interface OfflineLesson {
  courseId: number;
  courseTitle: string;
  lessonId: number;
  lessonTitle: string;
  lessonThumb?: string;
  scheduledDate: string;
  category: number | null;
  files: { type: "file"; id: string; title: string; mediaType: "video" | "image"; thumbnail?: string; url: string; seconds?: number; loop?: boolean; loopVideo?: boolean }[];
  instructions: { items: never[] };
}

/** A scheduled download shaped like a /today lesson, so the same screens can open it. */
export function lessonFromDownload(d: OfflineDownload): OfflineLesson {
  return {
    courseId: 0,
    courseTitle: "",
    lessonId: 0,
    lessonTitle: d.title ?? "",
    lessonThumb: d.image,
    scheduledDate: d.scheduledDate ?? "",
    category: d.category ?? null,
    files: d.messageFiles.filter(f => !!f.url).map((f, i) => ({
      type: "file" as const,
      id: f.id ?? `${d.downloadKey}-${i}`,
      title: f.name ?? "",
      mediaType: f.fileType === "image" ? "image" as const : "video" as const,
      thumbnail: f.image,
      url: f.url!,
      seconds: f.seconds,
      loop: f.loop,
      loopVideo: f.loopVideo
    })),
    instructions: { items: [] }
  };
}

/**
 * The lesson to show offline for one school type, or null.
 * @param saved  the last /today answer saved for this type (may be null)
 * @param downloads  every download on this TV
 * @param today  this TV's local date, YYYY-MM-DD
 */
export function pickOfflineLesson<T extends { scheduledDate: string }>(
  saved: T | null | undefined,
  downloads: OfflineDownload[],
  categoryId: number,
  today: string
): T | OfflineLesson | null {
  const candidates = downloads
    .filter(d => d.source === "cbn-schedule" && Number(d.category) === categoryId && !!d.scheduledDate && d.scheduledDate <= today && d.messageFiles.some(f => !!f.url))
    .sort((a, b) => (a.scheduledDate! < b.scheduledDate! ? 1 : -1));
  const newest = candidates[0];
  if (!newest) return saved ?? null;
  if (saved && (saved.scheduledDate || "") >= newest.scheduledDate!) return saved;
  return lessonFromDownload(newest);
}
