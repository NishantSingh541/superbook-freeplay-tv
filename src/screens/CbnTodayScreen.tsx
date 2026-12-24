import React, { useEffect, useState, useRef } from "react";
import { View, Text, TouchableHighlight, ActivityIndicator, Image, BackHandler, ScrollView, AppState } from "react-native";
import Icon from "react-native-vector-icons/MaterialIcons";
import { useTranslation } from "react-i18next";
import LinearGradient from "react-native-linear-gradient";
import { CachedData, ProviderAuthHelper, Styles, Colors, Typography, CbnAutoDownload, TimeoutHelper } from "../helpers";
import { DimensionHelper } from "../helpers/DimensionHelper";
import { getProvider } from "../providers";
import { MenuHeader, EmptyState } from "../components";
import type { ContentFile, TodayLesson } from "@churchapps/content-providers";

const K6_ROBOT_IMAGE = require("../images/k6-robot.png");
const PRESCHOOL_ROBOT_IMAGE = require("../images/preschool-robot.png");

// Today's date as e.g. "August 24, 2026" (client reference design), in the
// app's locale and Gregorian calendar (A6).
const formatTodayDate = () => DateHelper.formatDate(new Date(), "long");

type Props = {
  navigateTo(page: string, data?: any): void;
  providerId: string;
  sidebarState: (state: boolean) => void;
  sidebarExpanded?: boolean;
  initialCategory?: number;
};


// Shared card sizing — matches ContentBrowserScreen's folder/file cards so
// every grid in the app has a consistent, polished look.
import { findNodeHandle as rnFindNodeHandle } from "react-native";
import { Animated as RNAnimated } from "react-native";
import { decodeEntities, formatScheduleDate } from "../helpers/TextHelper";
import { MembershipHelper } from "../helpers/MembershipHelper";
import { DateHelper } from "../helpers/DateHelper";
import { SiteInfo, type SiteInfoCategory } from "../helpers/SiteInfo";
import { SiteReach } from "../helpers/AuthStatus";
import { StorageKeys } from "../helpers/StorageKeys";
import { DownloadIndex } from "../helpers/DownloadIndex";
import { pickOfflineLesson } from "../helpers/OfflineToday";
import { endFocusStop, crumbSeparator } from "../helpers/LayoutDirection";
import { categoryName } from "../helpers/SiteCategories";

const cardNodes: Record<string, any> = {};
// Tiles per row on the age-group screen; a site with more school types wraps to a new row.
const TILES_PER_ROW = 3;

/** One school type on this site and today's lesson for it (null if none is scheduled). */
type TodaySlot = { category: SiteInfoCategory; lesson: TodayLesson | null };
const CARD_IMAGE_HEIGHT = DimensionHelper.hp("25%");
const CARD_BORDER_RADIUS = 20;

const toMessageFile = (f: ContentFile) => ({
  id: f.id,
  name: f.title,
  url: f.url,
  fileType: f.mediaType,
  loop: f.loop,
  loopVideo: f.loopVideo,
  seconds: f.seconds,
  image: f.thumbnail
});

export const CbnTodayScreen = (props: Props) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  // C1 follow-up: one entry per school type the site has (one, two or more), in the site's order.
  const [slots, setSlots] = useState<TodaySlot[]>([]);
  // Offline on a TV that has never saved today's lessons: say so instead of "nothing scheduled".
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState(false);
  const [pickerLesson, setPickerLesson] = useState<TodayLesson | null>(null);
  const [lapsed, setLapsed] = useState(!CachedData.membershipActive);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  // Header date: the open lesson's scheduled date (not today's date). The two-tile screen has no single
  // lesson, so each tile shows its own date instead and the header shows none.
  const headerDate = (): string => {
    if (!pickerLesson) return "";
    const d = formatScheduleDate(pickerLesson.scheduledDate, "short");
    return d ? t("cbnToday.scheduledFor", "Scheduled {{date}}", { date: d }) : formatTodayDate();
  };
  const scaleAnimsRef = useRef<Record<string, RNAnimated.Value>>({});
  const getScaleAnim = (id: string) => {
    if (!scaleAnimsRef.current[id]) scaleAnimsRef.current[id] = new RNAnimated.Value(1);
    return scaleAnimsRef.current[id];
  };

  const focusStyle = (id: string) =>
    focusedId === id
      ? Styles.cardFocused
      : Styles.cardUnfocused;

  const playLesson = (lesson: TodayLesson, startIndex: number = 0) => {
    CachedData.messageFiles = lesson.files.map(toMessageFile);
    const backToData = { providerId: props.providerId, initialCategory: lesson.category ?? undefined };
    props.navigateTo("providerDownload", {
      providerId: props.providerId,
      coverImage: lesson.files[startIndex]?.thumbnail || lesson.lessonThumb || lesson.courseThumb,
      lessonImage: lesson.lessonThumb || lesson.courseThumb || lesson.files[0]?.thumbnail,
      category: lesson.category ?? undefined,
      scheduledDate: lesson.scheduledDate,
      title: lesson.lessonTitle,
      startIndex,
      folderStack: [],
      backToPage: "cbnToday",
      backToData
    });
  };

  const handleSelectLesson = (lesson: TodayLesson) => {
    if (lesson.files.length > 1) {
      // Show immediately with whatever files getTodayLesson bundled, then
      // silently upgrade. The /today endpoint's own playlist data often
      // lacks per-video thumbnails (confirmed against the website, which
      // shows real images exist for these same videos) — getPlaylistByLessonId
      // reliably includes them, same as Browse and auto-download already use.
      setPickerLesson(lesson);
      (async () => {
        try {
          const provider = getProvider(props.providerId);
          if (!provider?.getPlaylistByLessonId) return;
          const auth = await ProviderAuthHelper.refreshIfNeeded(props.providerId);
          const enrichedFiles = await TimeoutHelper.withTimeout(
            provider.getPlaylistByLessonId(lesson.lessonId, auth),
            8000,
            "enriching lesson files with thumbnails"
          );
          if (enrichedFiles && enrichedFiles.length > 0) {
            setPickerLesson(prev => (prev && prev.lessonId === lesson.lessonId ? { ...prev, files: enrichedFiles } : prev));
          }
        } catch (err) {
          console.error("[CbnToday] Failed to enrich picker files with thumbnails:", err);
          // Keep showing the original files — a video without a thumbnail
          // is still playable, just less visually complete.
        }
      })();
    } else {
      playLesson(lesson, 0);
    }
  };

  const handlePickerBack = () => {
    setPickerLesson(null);
    // With only one lesson today the picker was opened directly, so Back leaves to Browse.
    if (slots.filter(s => s.lesson).length < 2) {
      props.navigateTo("contentBrowser", { providerId: props.providerId, folderStack: [] });
    }
  };

  useEffect(() => {
    if (!pickerLesson) return;
    const backHandler = BackHandler.addEventListener("hardwareBackPress", () => {
      handlePickerBack();
      return true;
    });
    return () => backHandler.remove();
  }, [pickerLesson, slots]);

  // Top level of this screen (age-group tiles, loading or lapsed screen): Back opens the sidebar
  // instead of falling through to Android's default, which closes the app. The picker's handler
  // above registers later, so it still runs first while a lesson is open. If the sidebar is
  // already open, let Back fall through to normal Android TV behaviour.
  const sidebarExpandedRef = useRef(props.sidebarExpanded);
  sidebarExpandedRef.current = props.sidebarExpanded;
  useEffect(() => {
    const topBack = BackHandler.addEventListener("hardwareBackPress", () => {
      if (sidebarExpandedRef.current) return false;
      props.sidebarState(true);
      return true;
    });
    return () => topBack.remove();
  }, []);

  const loadToday = async () => {
    if (!CachedData.membershipActive) {
      setLapsed(true);
      setLoading(false);
      return;
    }
    setLapsed(false);
    setLoading(true);
    setError(false);
    loadStartRef.current = Date.now();
    // Two loads can overlap (e.g. the school-type list changed while the first was still
    // waiting on the server); only the newest may update the screen, or a slower first
    // load would put back the old list and images.
    const myLoad = ++loadVersionRef.current;
    try {
      const provider = getProvider(props.providerId);
      if (!provider || !provider.getTodayLesson) {
        props.navigateTo("contentBrowser", { providerId: props.providerId, folderStack: [] });
        return;
      }
      // Offline, refreshing an expired token fails or times out: carry on with the saved token
      // (the requests then fail fast and the offline fallback below takes over).
      const auth = await ProviderAuthHelper.refreshIfNeeded(props.providerId)
        .catch(async err => { console.warn("[CbnToday] Token refresh failed, using the saved sign-in:", err); return ProviderAuthHelper.getAuth(props.providerId); });
      // C1: this site's school types from its /info (cached), not fixed numbers. A site can have any number.
      await SiteInfo.ensure();
      const categories = SiteInfo.getCategories();
      let fetched: (TodayLesson | null)[];
      let unreachable: boolean;
      let fetchError: unknown = null;
      try {
        ({ value: fetched, unreachable } = await SiteReach.track(() => TimeoutHelper.withTimeout(
          Promise.all(categories.map(c => provider.getTodayLesson!(c.id, auth))),
          30000,
          "loading today's lessons"
        )));
      } catch (err) {
        // Timed out or failed outright: treat like offline, so saved lessons still show.
        console.warn("[CbnToday] Loading today's lessons failed; trying what this TV saved:", err);
        fetched = categories.map(() => null);
        unreachable = true;
        fetchError = err;
      }
      console.log(`[Timing] Today's lessons loaded in ${Date.now() - loadStartRef.current}ms (${categories.length} school types${unreachable ? ", site unreachable" : ""})`);
      failCountRef.current = 0;

      // The provider reports "no lesson" when the site can't be reached, which would read as
      // "nothing scheduled". Offline, use the last answer saved on this TV instead (UC-D-02);
      // downloaded videos then play from storage.
      let lessons: (TodayLesson | null)[] = fetched;
      if (unreachable) {
        const saved = await CachedData.getAsyncStorage(StorageKeys.todayLessons());
        const byId: Record<string, TodayLesson | null> = saved?.byCategory ?? {};
        const downloads = await DownloadIndex.getAll();
        const today = DateHelper.todayYmd();
        // Newest of: the saved /today answer, or a scheduled download dated today or earlier
        // (a lesson stays current until the next one in its school type takes over).
        lessons = categories.map(c => pickOfflineLesson(byId[String(c.id)] ?? null, downloads, c.id, today) as TodayLesson | null);
        console.log(`[CbnToday] Offline: ${lessons.filter(Boolean).length} lesson(s) from ${saved ? `answer saved ${new Date(saved.savedAt).toISOString()}` : "no saved answer"} and ${downloads.length} download(s)`);
        if (!saved && !lessons.some(Boolean)) {
          // A real error with nothing to fall back on: the quiet retries and Retry button below.
          if (fetchError) throw fetchError;
          // Never been online here and nothing downloaded: say "offline", not "nothing scheduled".
          if (myLoad !== loadVersionRef.current) return;
          setOffline(true);
          setLoading(false);
          return;
        }
      } else {
        const byCategory: Record<string, TodayLesson | null> = {};
        categories.forEach((c, i) => { byCategory[String(c.id)] = fetched[i] ?? null; });
        CachedData.setAsyncStorage(StorageKeys.todayLessons(), { savedAt: Date.now(), byCategory }).catch(() => {});
      }

      const nextSlots: TodaySlot[] = categories.map((category, i) => ({ category, lesson: lessons[i] ?? null }));
      if (myLoad !== loadVersionRef.current) return;
      setOffline(false);
      setSlots(nextSlots);
      const found = nextSlots.filter(s => s.lesson);
      if (found.length === 1) {
        // Only one school type has a lesson today: open it straight away.
        setLoading(false);
        handleSelectLesson(found[0].lesson!);
        return;
      }
      if (found.length > 1) {
        // Several: show the tiles, unless we came back from a lesson of a known type.
        setLoading(false);
        const back = found.find(s => s.lesson!.category === props.initialCategory || s.category.id === props.initialCategory);
        if (back) handleSelectLesson(back.lesson!);
        return;
      }
      // Offline with a saved answer that had nothing scheduled: don't ask the server about membership.
      if (unreachable) { setLoading(false); return; }
      // Nothing came back for any age group. The server now refuses lapsed accounts, so before
      // saying "no adventures scheduled", ask whether the account is simply lapsed.
      const stillActive = await MembershipHelper.checkStatus(props.providerId);
      if (stillActive === false) setLapsed(true);
      setLoading(false);
    } catch (ex) {
      if (myLoad !== loadVersionRef.current) return; // a newer load is handling it
      console.error("[CbnToday] Failed to load today's lessons, retrying silently:", ex);
      // No error screen — a stalled connection after the device has been
      // idle for a while is common and usually resolves on the very next
      // attempt. Keep the loading state up and just quietly try again
      // rather than making the user tap a manual retry button.
      failCountRef.current += 1;
      console.log(`[Timing] Today's lessons failed after ${Date.now() - loadStartRef.current}ms (attempt ${failCountRef.current}/3)`);
      if (failCountRef.current >= 3) {
        // Silent retries exhausted: stop spinning and offer a Retry button instead.
        setLoading(false);
        setError(true);
        return;
      }
      retryTimeoutRef.current = setTimeout(() => {
        if (isMountedRef.current) loadToday();
      }, 3000);
    }
  };

  // The site's school types changed (added, hidden, reordered, new artwork) after this screen
  // loaded from the cached copy: reload the tiles, but don't pull the user out of an open lesson.
  const pickerOpenRef = useRef(false);
  pickerOpenRef.current = !!pickerLesson;
  useEffect(() => SiteInfo.subscribe(() => {
    if (isMountedRef.current && !pickerOpenRef.current) loadToday();
  }), []);

  useEffect(() => CachedData.subscribeMembership(active => {
    setLapsed(!active);
    if (active) loadToday();
  }), []);

  const retryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failCountRef = useRef(0);
  const loadStartRef = useRef(0);
  const loadVersionRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    CachedData.preventSidebarExpand = true;
    loadToday().finally(() => {
      CachedData.preventSidebarExpand = false;
    });
    // Also check for any newly scheduled lessons right now, so a lesson
    // scheduled seconds ago starts downloading immediately rather than
    // waiting for the next periodic background check.
    CbnAutoDownload.run();
  }, [props.providerId]);

  // If the app has been sitting idle/backgrounded for a while, the
  // connection can go stale. Refresh proactively the moment it's brought
  // back to the foreground, rather than waiting for the user to tap in
  // and hit a doomed request against a dead connection.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", nextState => {
      if (nextState === "active") {
        console.log("[CbnToday] App resumed — refreshing today's lessons");
        loadToday();
      }
    });
    return () => subscription.remove();
  }, [props.providerId]);

  if (lapsed) {
    return (
      <View style={{ ...Styles.menuScreen, flex: 1 }}>
        <MenuHeader headerText={t("cbnToday.chooseCategory", "Which age group are you teaching?")} />
        <View style={{ ...Styles.menuWrapper, flex: 90 }}>
          <EmptyState
            icon="lock-outline"
            message={t("cbnToday.membershipLapsed", "Your membership has lapsed")}
            subMessage={t("cbnToday.membershipLapsedSub", "Renew your membership to see today's lessons. Lessons you already downloaded are still available in Downloads.")}
          />
        </View>
      </View>
    );
  }

  if (offline && !lapsed && !loading) {
    return (
      <View style={{ flex: 1 }}>
        <EmptyState
          icon="wifi-off"
          message={t("offline.subtitle", "Internet access is currently unavailable")}
          subMessage={t("offline.canPlayDownloaded", "You can still play what was downloaded in advance.")}
          actionLabel={t("downloads.header", "Downloads")}
          onAction={() => props.navigateTo("downloads")}
        />
      </View>
    );
  }

  if (error && !lapsed) {
    return (
      <View style={{ flex: 1 }}>
        <EmptyState
          icon="wifi-off"
          message={t("cbnToday.loadFailed", "Couldn't load today's lessons")}
          subMessage={t("cbnToday.loadFailedSub", "Check the internet connection, then try again. Downloaded lessons still play from Downloads.")}
          actionLabel={t("common.retry", "Retry")}
          onAction={() => { failCountRef.current = 0; loadToday(); }}
        />
      </View>
    );
  }

  if (loading) {
    return (
      <View style={{ ...Styles.menuScreen, flex: 1 }}>
        <LinearGradient colors={[Colors.background, Colors.surface, Colors.surfaceDark]} style={{ flex: 1, width: "100%", alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: Typography.bodyMedium, marginTop: DimensionHelper.hp("3%") }}>
            {t("cbnToday.loading", "Checking today's lessons...")}
          </Text>
        </LinearGradient>
      </View>
    );
  }

  if (error) {
    return (
      <View style={{ ...Styles.menuScreen, flex: 1 }}>
        <LinearGradient colors={[Colors.background, Colors.surface, Colors.surfaceDark]} style={{ flex: 1, width: "100%", alignItems: "center", justifyContent: "center" }}>
          <Text style={{ ...Styles.whiteText, marginBottom: DimensionHelper.hp("2%") }}>
            {t("cbnToday.loadFailed", "Couldn't load today's lessons.")}
          </Text>
          <TouchableHighlight
            style={{ backgroundColor: Colors.primaryDark, paddingVertical: DimensionHelper.hp("1.5%"), paddingHorizontal: DimensionHelper.wp("3%"), borderRadius: 12 }}
            underlayColor={Colors.primary}
            onPress={loadToday}
            hasTVPreferredFocus={true}
          >
            <Text style={Styles.smallWhiteText}>{t("cbnToday.tryAgain", "Try Again")}</Text>
          </TouchableHighlight>
        </LinearGradient>
      </View>
    );
  }

  // A lesson with multiple videos: show each one as a selectable card,
  // styled to match ContentBrowserScreen's file cards exactly.
  if (pickerLesson) {
    const provider = getProvider(props.providerId);
    const categoryDisplayName = (category: number | null) => {
      return categoryName(t, SiteInfo.getCategory(category));
    };
    const breadcrumbs = [
      provider?.name || "CBN",
      categoryDisplayName(pickerLesson.category),
      pickerLesson.courseTitle,
      pickerLesson.lessonTitle
    ].filter(Boolean);

    return (
      <View style={{ ...Styles.menuScreen, flex: 1 }}>
        <MenuHeader
          headerText={pickerLesson.lessonTitle}
          badgeText={t("cbnToday.currentLesson", "Current Lesson")}
          dateText={headerDate()}
        />
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            paddingHorizontal: DimensionHelper.wp("2.5%"),
            paddingVertical: DimensionHelper.hp("1%"),
            backgroundColor: Colors.surfaceDark
          }}>
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <View key={`${crumb}-${idx}`} style={{ flexDirection: "row", alignItems: "center" }}>
                {isLast ? (
                  <View
                    style={{
                      backgroundColor: Colors.surface,
                      borderRadius: 20,
                      paddingVertical: DimensionHelper.hp("0.6%"),
                      paddingHorizontal: DimensionHelper.wp("1.5%")
                    }}>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: Colors.textPrimary,
                        fontSize: Typography.labelLarge,
                        fontWeight: "600"
                      }}>
                      {crumb}
                    </Text>
                  </View>
                ) : (
                  <Text
                    numberOfLines={1}
                    style={{
                      color: Colors.textSubtle,
                      fontSize: Typography.labelLarge,
                      fontWeight: "400"
                    }}>
                    {crumb}
                  </Text>
                )}
                {!isLast && (
                  <Text
                    style={{
                      color: Colors.textDimmed,
                      fontSize: Typography.labelLarge,
                      marginHorizontal: DimensionHelper.wp("0.6%")
                    }}>
                    {crumbSeparator()}
                  </Text>
                )}
              </View>
            );
          })}
          <View style={{ flex: 1 }} />
          {pickerLesson.lessonNumber && (
            <View
              style={{
                backgroundColor: Colors.primary,
                borderRadius: 20,
                paddingVertical: DimensionHelper.hp("0.6%"),
                paddingHorizontal: DimensionHelper.wp("1.5%")
              }}>
              <Text
                numberOfLines={1}
                style={{
                  color: "#fff",
                  fontSize: Typography.labelLarge,
                  fontWeight: "700"
                }}>
                {t("cbnToday.lessonNumber", "Lesson {{number}}", { number: pickerLesson.lessonNumber })}
              </Text>
            </View>
          )}
        </View>
        <LinearGradient colors={[Colors.background, Colors.surface, Colors.surfaceDark]} style={{ flex: 1, width: "100%" }}>
          <ScrollView contentContainerStyle={{ paddingHorizontal: DimensionHelper.wp("1%") }}>
          {Array.from({ length: Math.ceil(pickerLesson.files.length / 3) }, (_, rowIndex) => (
            <View key={`row-${rowIndex}`} style={{ flexDirection: "row" }}>
            {pickerLesson.files.slice(rowIndex * 3, rowIndex * 3 + 3).map((file, colIndex) => {
              const index = rowIndex * 3 + colIndex;
              const isVideo = file.mediaType === "video";
              const isFocused = focusedId === file.id;
              return (
                <TouchableHighlight
                  key={file.id}
                  testID={`cbn-today-video-${index}${isFocused ? "-focused" : ""}`}
                  style={{
                    flex: 1,
                    maxWidth: "31%",
                    alignItems: "center",
                    marginHorizontal: DimensionHelper.wp("1%"),
                    padding: 10,
                    borderRadius: 16
                  }}
                  underlayColor="transparent"
                  ref={(el: any) => { cardNodes[file.id] = el; }}
                  {...endFocusStop((colIndex === 2 || index === pickerLesson.files.length - 1) && cardNodes[file.id] ? rnFindNodeHandle(cardNodes[file.id]) : undefined)}
                  onPress={() => playLesson(pickerLesson, index)}
                  onFocus={() => {
                    CachedData.cardFocused = true;
                    CachedData.cardAtLeftEdge = colIndex === 0;
                    (CachedData as any).cardFocusChangedAt = Date.now();
                    setFocusedId(file.id);
                    RNAnimated.spring(getScaleAnim(file.id), { toValue: 1.08, useNativeDriver: true, friction: 6, tension: 80 }).start();
                  }}
                  onBlur={() => {
                    CachedData.cardFocused = false;
                    setFocusedId(prev => (prev === file.id ? null : prev));
                    RNAnimated.spring(getScaleAnim(file.id), { toValue: 1, useNativeDriver: true, friction: 6, tension: 80 }).start();
                  }}
                  hasTVPreferredFocus={index === 0}
                >
                  <RNAnimated.View style={{
                    width: "100%",
                    borderRadius: 20,
                    overflow: "hidden",
                    transform: [{ scale: getScaleAnim(file.id) }],
                    borderWidth: 3,
          borderColor: isFocused ? Colors.focusRing : "transparent"
                  }}>
                    <View style={{ position: "relative" }}>
                      {file.thumbnail ? (
                        <Image
                          style={{ height: CARD_IMAGE_HEIGHT, width: "100%", borderRadius: 20 }}
                          resizeMode="cover"
                          source={{ uri: file.thumbnail }}
                        />
                      ) : (
                        <View
                          style={{
                            height: CARD_IMAGE_HEIGHT,
                            width: "100%",
                            borderRadius: 20,
                            backgroundColor: Colors.backgroundCard,
                            justifyContent: "center",
                            alignItems: "center"
                          }}>
                          <Icon name="play-circle-outline" size={DimensionHelper.wp("4%")} color="rgba(255,255,255,0.5)" />
                        </View>
                      )}
                      {isVideo && file.thumbnail && (
                        <View style={{ position: "absolute", top: 0, start: 0, end: 0, bottom: 0, justifyContent: "center", alignItems: "center" }}>
                          <View style={{ backgroundColor: "rgba(0,0,0,0.5)", borderRadius: 30, padding: 8 }}>
                            <Icon name="play-arrow" size={DimensionHelper.wp("3%")} color="#fff" />
                          </View>
                        </View>
                      )}
                    </View>
                    <Text
                      style={{ color: "#fff", fontSize: DimensionHelper.wp("1.2%"), marginTop: DimensionHelper.hp("1%"), textAlign: "center" }}
                      numberOfLines={2}>
                      {decodeEntities(file.title)}
                    </Text>
                    <Text
                      style={{ color: "rgba(255,255,255,0.6)", fontSize: DimensionHelper.wp("1%"), marginTop: 2, textAlign: "center" }}
                      numberOfLines={1}>
                      {isVideo ? t("contentBrowser.fileType.video") : t("contentBrowser.fileType.image")}
                    </Text>
                  </RNAnimated.View>
                </TouchableHighlight>
              );
            })}
            </View>
          ))}
          </ScrollView>
        </LinearGradient>
      </View>
    );
  }

  // Both categories scheduled today — let the leader pick which one plays.
  // Shows the real course/lesson image plus episode + lesson details,
  // matching the scheduler's own card layout (e.g. "Ep. 111 — He is Risen" /
  // "Lesson 1: Jesus Forgives My Sins").
  // Static branding tile per client design: shows the curriculum's mascot
  // icon + a two-line brand/category label, instead of previewing today's
  // specific episode thumbnail/title. `lesson` is still used to gate
  // selection (guard against selecting an empty category) but no longer
  // drives what's displayed on the tile itself.
  const categoryTile = (
    id: string,
    brandName: string,
    curriculumLabel: string,
    robotImage: any | null,
    remoteImage: string | undefined,
    lesson: TodayLesson | null,
    onPress: () => void,
    autoFocus: boolean,
    atLeftEdge: boolean
  ) => {
    return (
      <TouchableHighlight
        testID={`cbn-today-${id}${focusedId === id ? "-focused" : ""}`}
        style={{
          // Three per row, sized like Browse's cards (percent of the row, so the sidebar doesn't matter).
          width: "31%",
          marginHorizontal: "1%",
          marginBottom: DimensionHelper.hp("3%")
        }}
        underlayColor="transparent"
        onPress={onPress}
        onFocus={() => { CachedData.noteCardFocus(atLeftEdge); setFocusedId(id); }}
        onBlur={() => { CachedData.cardFocused = false; setFocusedId(prev => (prev === id ? null : prev)); }}
        hasTVPreferredFocus={autoFocus}
      >
        <View style={{ width: "100%" }}>
          <View
            style={{
              height: CARD_IMAGE_HEIGHT,
              width: "100%",
              borderRadius: CARD_BORDER_RADIUS,
              backgroundColor: Colors.backgroundCard,
              justifyContent: "center",
              alignItems: "center",
              overflow: "hidden",
              ...focusStyle(id)
            }}>
            {remoteImage ? (
              // The site's own artwork for this school type (ACF field), when set.
              <Image
                style={{ width: "100%", height: "100%" }}
                resizeMode="contain"
                source={{ uri: remoteImage }}
              />
            ) : robotImage ? (
              <Image
                style={{ width: "100%", height: "100%" }}
                resizeMode="contain"
                source={robotImage}
              />
            ) : (
              // A school type the app has no artwork for yet.
              <Icon name="school" size={DimensionHelper.wp("6%")} color="rgba(255,255,255,0.5)" />
            )}
          </View>
          <Text
            style={{ color: "#fff", fontSize: DimensionHelper.wp("1.3%"), marginTop: DimensionHelper.hp("1%"), textAlign: "center" }}
            numberOfLines={1}>
            {brandName}
          </Text>
          {!!curriculumLabel && (
            <Text
              style={{ color: "rgba(255,255,255,0.6)", fontSize: DimensionHelper.wp("1.1%"), marginTop: 2, textAlign: "center" }}
              numberOfLines={1}>
              {curriculumLabel}
            </Text>
          )}
          {!lesson && (
            <Text
              style={{ color: "rgba(255,255,255,0.4)", fontSize: DimensionHelper.wp("1%"), marginTop: DimensionHelper.hp("0.5%"), textAlign: "center", paddingHorizontal: DimensionHelper.wp("1%") }}>
              {t("cbnToday.notScheduled", "No adventures scheduled yet. Schedule a new lesson to plan your children's next adventure.")}
            </Text>
          )}
        </View>
      </TouchableHighlight>
    );
  };

  return (
    <View style={{ ...Styles.menuScreen, flex: 1 }}>
      <MenuHeader
        headerText={slots.length > 1 ? t("cbnToday.chooseCategory", "Which age group are you teaching?") : t("nav.todayLesson", "Today's Lesson")}
        badgeText={t("cbnToday.currentLesson", "Current Lesson")}
        dateText={headerDate()}
      />
      <LinearGradient colors={[Colors.background, Colors.surface, Colors.surfaceDark]} style={{ flex: 1, width: "100%", alignItems: "flex-start", justifyContent: "flex-start", paddingTop: DimensionHelper.hp("1%"), paddingStart: DimensionHelper.wp("1%") }}>
        {slots.length <= 1 && (
          // No category choice to make: either the site has a single school type with nothing
          // scheduled today (one with a lesson opens it directly), or none is known yet.
          <EmptyState
            icon="event-busy"
            message={t("cbnToday.notScheduled", "No adventures scheduled yet. Schedule a new lesson to plan your children's next adventure.")}
            actionLabel={t("contentBrowser.browseAllLessons", "Browse All Lessons")}
            onAction={() => props.navigateTo("contentBrowser", { providerId: props.providerId, folderStack: [] })}
          />
        )}
        {/* Padding inside the scroll area leaves room for the focused tile's 1.08 zoom and border, which the edge would clip. */}
        <ScrollView style={{ width: "100%" }} contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", paddingTop: DimensionHelper.hp("3%"), paddingHorizontal: DimensionHelper.wp("1%") }}>
          {slots.length > 1 && slots.map((slot, index) => {
            const { category, lesson } = slot;
            // The two school types the app has artwork for; any other uses the site's own name.
            const tile = category.key === "primary"
              ? { brand: t("cbnToday.k6Brand", "Superbook Academy"), curriculum: t("cbnToday.k6Curriculum", "Primary School Curriculum"), image: K6_ROBOT_IMAGE }
              : category.key === "preschool"
                ? { brand: t("cbnToday.preschoolBrand", "GizmoGo!"), curriculum: t("cbnToday.preschoolCurriculum", "Preschool Curriculum"), image: PRESCHOOL_ROBOT_IMAGE }
                : { brand: categoryName(t, category) || t("cbnToday.k6Brand", "Superbook Academy"), curriculum: "", image: null };
            return (
              <React.Fragment key={category.key}>
                {categoryTile(
                  category.key,
                  tile.brand,
                  tile.curriculum,
                  tile.image,
                  // Today's Lesson image; else built-in artwork; else (new types) the Browse image; else an icon.
                  category.todayImage ?? (tile.image ? undefined : category.browseImage),
                  lesson,
                  () => lesson && handleSelectLesson(lesson),
                  index === 0,
                  index % TILES_PER_ROW === 0
                )}
              </React.Fragment>
            );
          })}
        </ScrollView>
      </LinearGradient>
    </View>
  );
};
