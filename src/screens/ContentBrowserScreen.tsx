import React, { useEffect } from "react";
import {
  ActivityIndicator,
  Image,
  View,
  FlatList,
  TouchableHighlight,
  BackHandler,
  Text,
  AppState,
  Animated
} from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "react-native-vector-icons/MaterialIcons";
import { SvgUri } from "react-native-svg";
import { DimensionHelper } from "../helpers/DimensionHelper";
import {
  ContentItem,
  ContentFolder,
  ContentFile,
  isContentFolder,
  isContentFile
} from "../interfaces";
import { Styles, CachedData, ProviderAuthHelper, ProviderSettingsHelper, Colors, Typography, TimeoutHelper } from "../helpers";
import { MenuHeader, SkeletonCard, EmptyState } from "../components";
import { findNodeHandle as rnFindNodeHandle } from "react-native";
import { decodeEntities } from "../helpers/TextHelper";
import { SiteInfo } from "../helpers/SiteInfo";
import { endFocusStop, crumbSeparator } from "../helpers/LayoutDirection";
import { categoryName } from "../helpers/SiteCategories";

const cardNodes: Record<string, any> = {};
import { getProvider } from "../providers";

// Display-only rename: the server's category is still named "K-6" (Primary term),
// but it is shown to users as "Primary School". Image matching and navigation
// keep using the original title, so only the on-screen text changes.
const displayTitle = (title?: string) => (title && title.trim() === "K-6" ? "Primary School" : title ?? "");

const K6_TILE_IMAGE = require("../images/k6-tile.png");
const PRESCHOOL_TILE_IMAGE = require("../images/preschool-tile.png");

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

type Props = {
  navigateTo(page: string, data?: any): void;
  sidebarState: (state: boolean) => void;
  sidebarExpanded?: boolean;
  providerId: string;
  /** Navigation stack of folders (empty = root level) */
  folderStack?: ContentFolder[];
};

type AutoFolder = ContentFolder & { autoEntered?: boolean };

export const ContentBrowserScreen = (props: Props) => {
  const { t } = useTranslation();
  const [items, setItems] = React.useState<ContentItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [fetching, setFetching] = React.useState(false);
  const [focusedItemId, setFocusedItemId] = React.useState<string | null>(null);
  const [membershipLapsed, setMembershipLapsed] = React.useState(false);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const failCountRef = React.useRef(0);
  const loadStartRef = React.useRef(0);
  React.useEffect(() => CachedData.subscribeMembership(active => {
    if (!active) {
      setMembershipLapsed(true);
      setItems([]);
      setLoading(false);
    } else {
      setMembershipLapsed(false);
      props.navigateTo("contentBrowser", { providerId: props.providerId, folderStack: props.folderStack || [] });
    }
  }), []);
  const initialFocusSet = React.useRef(false);
  const focusedIndexRef = React.useRef<number>(0);
  // Persistent per-card scale animation, keyed by folder id, so each card's
  // focus/blur transition animates smoothly instead of snapping instantly.
  const scaleAnimsRef = React.useRef<Map<string, Animated.Value>>(new Map());
  const getScaleAnim = (id: string) => {
    if (!scaleAnimsRef.current.has(id)) {
      scaleAnimsRef.current.set(id, new Animated.Value(1));
    }
    return scaleAnimsRef.current.get(id)!;
  };
  const listRef = React.useRef<FlatList>(null);
  const requestVersionRef = React.useRef(0);

  const provider = getProvider(props.providerId);
  const folderStack = props.folderStack || [];
  const currentFolder = folderStack.length > 0 ? folderStack[folderStack.length - 1] : null;
  // A site with a single school type skips the one-tile category screen: Browse opens that
  // category directly (marked autoEntered), and it then acts as the top level for Back,
  // the header and the breadcrumbs.
  const autoRoot = (folderStack[0] as AutoFolder | undefined)?.autoEntered === true;
  const visibleStack = autoRoot ? folderStack.slice(1) : folderStack;

  const screenKey = `contentBrowser_${props.providerId}_${currentFolder?.id || "root"}`;

  const styles: any = {
    list: {
      flex: 1,
      marginHorizontal: "auto",
      width: "100%",
      paddingHorizontal: DimensionHelper.wp("1%")
    },
    item: {
      flex: 1,
      maxWidth: "31%",
      alignItems: "center",
      marginHorizontal: DimensionHelper.wp("1%"),
      padding: 10,
      borderRadius: 16
    }
  };

  const loadData = async () => {
    if (!provider) {
      console.error(`Provider ${props.providerId} not found`);
      setLoading(false);
      return;
    }

    if (!ProviderSettingsHelper.getLibraryEnabledSync(props.providerId)) {
      props.navigateTo("providers");
      return;
    }

    // UC-D-03: a lapsed membership blocks catalog browsing entirely.
    // Already-downloaded content is untouched — this only affects Browse.
    if (!CachedData.membershipActive) {
      setMembershipLapsed(true);
      setItems([]);
      setLoading(false);
      return;
    }
    setMembershipLapsed(false);

    const version = ++requestVersionRef.current;
    setLoading(true);
    setLoadFailed(false);
    loadStartRef.current = Date.now();

    try {
      const auth = await ProviderAuthHelper.refreshIfNeeded(props.providerId);
      if (version !== requestVersionRef.current) return;

      const data = await TimeoutHelper.withTimeout(
        provider.browse(currentFolder?.path ?? null, auth),
        30000,
        "browsing content"
      );
      if (version !== requestVersionRef.current) return;
      console.log(`[Timing] Browse loaded in ${Date.now() - loadStartRef.current}ms`);
      failCountRef.current = 0;

      // Only one category on this site (the admin may hide the others at any time): go straight in.
      if (!currentFolder && data.length === 1 && isContentFolder(data[0]) && !data[0].isLeaf) {
        console.log(`[ContentBrowser] Single category "${data[0].title}", opening it directly`);
        props.navigateTo("contentBrowser", {
          providerId: props.providerId,
          folderStack: [{ ...data[0], title: categoryName(t, SiteInfo.getCategory(Number(data[0].id))) || decodeEntities(data[0].title), autoEntered: true } as AutoFolder]
        });
        return;
      }

      // Top level = school types: show the name the admin set for the TV (or the app's translated
      // name for Primary/Preschool), the same as Today's Lesson, instead of the raw term name.
      const titled = (i: ContentItem) => {
        const own = decodeEntities(i.title);
        if (currentFolder) return own;
        return categoryName(t, SiteInfo.getCategory(Number(i.id))) || own;
      };
      setItems(data.map(i => ({ ...i, title: titled(i) })) as ContentItem[]);
      setLoading(false);
      // Allow sidebar to expand via focus now that content is loaded
      CachedData.preventSidebarExpand = false;
    } catch (ex) {
      console.error("[ContentBrowser] Failed to load content, retrying silently:", ex);
      // No error screen — keep the loading state and quietly retry rather
      // than leaving the screen stuck (this previously had no error
      // handling at all, so a stalled connection left it loading forever).
      failCountRef.current += 1;
      console.log(`[Timing] Browse failed after ${Date.now() - loadStartRef.current}ms (attempt ${failCountRef.current}/3)`);
      if (failCountRef.current >= 3) {
        // Silent retries exhausted: stop spinning and offer a Retry button instead.
        if (version === requestVersionRef.current) { setLoading(false); setLoadFailed(true); }
        return;
      }
      setTimeout(() => {
        if (version === requestVersionRef.current) loadData();
      }, 3000);
    }
  };

  const withLessonNumber = (f: ContentFolder, idx?: number): ContentFolder =>
    idx !== undefined ? ({ ...f, lessonNumber: idx + 1 } as ContentFolder & { lessonNumber?: number }) : f;

  const handleSelectFolder = async (folder: ContentFolder, index?: number) => {
    if (!provider || fetching) return;

    const version = ++requestVersionRef.current;
    setFetching(true);

    try {
      const auth = await ProviderAuthHelper.refreshIfNeeded(props.providerId);
      if (version !== requestVersionRef.current) return;

      if (folder.isLeaf) {
        console.log(`[ContentBrowser] handleSelectFolder: leaf folder "${displayTitle(folder.title)}" path=${folder.path}`);
        const files = provider.getPlaylist ? await provider.getPlaylist(folder.path, auth) : null;
        console.log(`[ContentBrowser] handleSelectFolder: getPlaylist returned ${files ? files.length + " files" : "null"}`);
        if (version !== requestVersionRef.current) return;

        if (files && files.length > 0) {
          CachedData.messageFiles = files.map(toMessageFile);

          props.navigateTo("providerDownload", {
            providerId: props.providerId,
            coverImage: folder.thumbnail,
            title: folder.title,
            startIndex: 0,
            folderStack: [...folderStack, withLessonNumber(folder, index)]
          });
        } else {
          console.warn(`[ContentBrowser] handleSelectFolder: no files for leaf "${displayTitle(folder.title)}" — showing empty state`);
          props.navigateTo("contentBrowser", {
            providerId: props.providerId,
            folderStack: [...folderStack, withLessonNumber(folder, index)]
          });
        }
        return;
      }

      const contents = await provider.browse(folder.path, auth);
      if (version !== requestVersionRef.current) return;

      const files = contents.filter((item): item is ContentFile => item.type === "file");

      if (files.length > 0 && !folder.browseAsGrid) {
        CachedData.messageFiles = files.map(toMessageFile);

        props.navigateTo("providerDownload", {
          providerId: props.providerId,
          coverImage: folder.thumbnail,
          title: folder.title,
          startIndex: 0,
          folderStack: [...folderStack, withLessonNumber(folder, index)]
        });
      } else {
        props.navigateTo("contentBrowser", {
          providerId: props.providerId,
          folderStack: [...folderStack, withLessonNumber(folder, index)]
        });
      }
    } finally {
      setFetching(false);
    }
  };

  const handleSelectFile = (file: ContentFile) => {
    const files = items.filter((item): item is ContentFile => item.type === "file");

    CachedData.messageFiles = files.map(toMessageFile);

    const startIndex = files.findIndex(f => f.id === file.id);

    props.navigateTo("providerDownload", {
      providerId: props.providerId,
      coverImage: file.thumbnail || currentFolder?.thumbnail,
      title: currentFolder?.title || file.title,
      startIndex: startIndex >= 0 ? startIndex : 0,
      folderStack
    });
  };

  const _handleSelect = (item: ContentItem) => {
    if (isContentFolder(item)) {
      handleSelectFolder(item);
    } else if (isContentFile(item)) {
      handleSelectFile(item);
    }
  };

  const getFolderCard = (folder: ContentFolder, index: number) => {
    const savedIndex = CachedData.lastFocusedIndex[screenKey];
    const shouldFocus = !props.sidebarExpanded && !initialFocusSet.current
      && (savedIndex !== undefined ? index === savedIndex : index === 0);
    // School type tiles (top level): the site's own image (ACF, sent as the folder thumbnail)
    // wins; without one, Primary and Preschool use the artwork built into the app.
    const titleLower = folder.title.trim().toLowerCase();
    const categoryKey = folderStack.length === 0 ? SiteInfo.getCategoryKey(Number(folder.id)) : null;
    const isPrimaryTile = categoryKey === "primary" || (folderStack.length === 0 && titleLower === "k-6");
    const isPreschoolTile = categoryKey === "preschool" || (folderStack.length === 0 && titleLower === "preschool");
    const localOverrideImage = folder.thumbnail ? null
      : isPrimaryTile ? K6_TILE_IMAGE
        : isPreschoolTile ? PRESCHOOL_TILE_IMAGE
          : null;
    const folderImage = folder.thumbnail || currentFolder?.thumbnail || provider?.logos.dark;
    const isLogoFallback = !folder.thumbnail && !currentFolder?.thumbnail;
    const isSvg = folderImage?.toLowerCase().endsWith(".svg");
    const isFocused = focusedItemId === folder.id;

    const scaleAnim = getScaleAnim(folder.id);
    return (
      <TouchableHighlight
        testID={`cb-folder-${folder.id}${isFocused ? "-focused" : ""}`}
        ref={(el: any) => { cardNodes[folder.id] = el; }}
        {...endFocusStop((index % 3 === 2 || index === items.length - 1) && cardNodes[folder.id] ? rnFindNodeHandle(cardNodes[folder.id]) : undefined)}
        style={styles.item}
        underlayColor="transparent"
        onPress={() => { CachedData.lastFocusedIndex[screenKey] = index; handleSelectFolder(folder, folderStack.length === 2 ? index : undefined); }}
        onFocus={() => {
          initialFocusSet.current = true;
          focusedIndexRef.current = index;
          CachedData.lastFocusedIndex[screenKey] = index;
          CachedData.noteCardFocus(index % 3 === 0);
          setFocusedItemId(folder.id);
          Animated.spring(scaleAnim, { toValue: 1.08, useNativeDriver: true, friction: 6, tension: 80 }).start();
        }}
        onBlur={() => {
          CachedData.cardFocused = false;
          setFocusedItemId(prev => prev === folder.id ? null : prev);
          Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true, friction: 6, tension: 80 }).start();
        }}
        hasTVPreferredFocus={shouldFocus}>
        <Animated.View style={{
          width: "100%",
          borderRadius: 20,
          overflow: "hidden",
          transform: [{ scale: scaleAnim }],
          borderWidth: 3,
          borderColor: isFocused ? Colors.focusRing : "transparent"
        }}>
          {localOverrideImage ? (
            <Image
              style={{
                height: DimensionHelper.hp("25%"),
                width: "100%",
                borderRadius: 20
              }}
              resizeMode="contain"
              source={localOverrideImage}
            />
          ) : folderImage ? (
            isSvg ? (
              <View style={{
                height: DimensionHelper.hp("25%"),
                width: "100%",
                borderRadius: 20,
                justifyContent: "center",
                alignItems: "center",
                backgroundColor: Colors.surface
              }}>
                <SvgUri uri={folderImage} width="60%" height="60%" />
              </View>
            ) : isLogoFallback ? (
              <View style={{
                height: DimensionHelper.hp("25%"),
                width: "100%",
                borderRadius: 20,
                justifyContent: "center",
                alignItems: "center",
                backgroundColor: Colors.surface
              }}>
                <Image
                  style={{
                    height: "80%",
                    width: "80%"
                  }}
                  resizeMode="contain"
                  source={{ uri: folderImage }}
                />
              </View>
            ) : (
              <Image
                style={{
                  height: DimensionHelper.hp("25%"),
                  width: "100%",
                  borderRadius: 20
                }}
                resizeMode="cover"
                source={{ uri: folderImage }}
              />
            )
          ) : (
            <View
              style={{
                height: DimensionHelper.hp("25%"),
                width: "100%",
                borderRadius: 20,
                justifyContent: "center",
                alignItems: "center",
                backgroundColor: Colors.surface,
                borderWidth: 1,
                borderColor: Colors.borderSubtle
              }}>
              <Icon
                name="folder"
                size={DimensionHelper.wp("8%")}
                color="rgba(255,255,255,0.4)"
              />
              <Text
                style={{
                  color: "rgba(255,255,255,0.7)",
                  fontSize: DimensionHelper.wp("1.5%"),
                  textAlign: "center",
                  paddingHorizontal: 12,
                  marginTop: DimensionHelper.hp("1.5%")
                }}
                numberOfLines={2}
                ellipsizeMode="tail">
                {displayTitle(folder.title)}
              </Text>
            </View>
          )}
          {folderImage && (
            <>
              <Text
                style={{
                  color: "#fff",
                  fontSize: DimensionHelper.wp("1.2%"),
                  marginTop: DimensionHelper.hp("1%"),
                  textAlign: "center"
                }}
                numberOfLines={2}>
                {displayTitle(folder.title)}
              </Text>
              {folderStack.length === 2 && (
                <Text
                  style={{
                    color: "rgba(255,255,255,0.6)",
                    fontSize: DimensionHelper.wp("1%"),
                    marginTop: 2,
                    textAlign: "center"
                  }}
                  numberOfLines={1}>
                  {t("contentBrowser.lessonNumber", "Lesson {{number}}", { number: index + 1 })}
                </Text>
              )}
            </>
          )}
        </Animated.View>
      </TouchableHighlight>
    );
  };

  const getFileCard = (file: ContentFile, index: number) => {
    const isVideo = file.mediaType === "video";
    const savedIndex = CachedData.lastFocusedIndex[screenKey];
    const shouldFocus = !props.sidebarExpanded && !initialFocusSet.current
      && (savedIndex !== undefined ? index === savedIndex : index === 0);
    const isFocused = focusedItemId === file.id;

    return (
      <TouchableHighlight
        testID={`cb-file-${file.id}${isFocused ? "-focused" : ""}`}
        ref={(el: any) => { cardNodes[file.id] = el; }}
        {...endFocusStop((index % 3 === 2 || index === items.length - 1) && cardNodes[file.id] ? rnFindNodeHandle(cardNodes[file.id]) : undefined)}
        style={{
          ...styles.item,
          borderRadius: 20,
          ...(isFocused ? Styles.cardFocused : Styles.cardUnfocused)
        }}
        underlayColor="transparent"
        onPress={() => { CachedData.lastFocusedIndex[screenKey] = index; handleSelectFile(file); }}
        onFocus={() => { initialFocusSet.current = true; focusedIndexRef.current = index; CachedData.lastFocusedIndex[screenKey] = index; CachedData.noteCardFocus(index % 3 === 0); setFocusedItemId(file.id); }}
        onBlur={() => { CachedData.cardFocused = false; setFocusedItemId(prev => prev === file.id ? null : prev); }}
        hasTVPreferredFocus={shouldFocus}>
        <View style={{ width: "100%" }}>
          <View style={{ position: "relative" }}>
            {file.thumbnail ? (
              <Image
                style={{
                  height: DimensionHelper.hp("25%"),
                  width: "100%",
                  borderRadius: 20
                }}
                resizeMode="contain"
                source={{ uri: file.thumbnail }}
              />
            ) : (
              <View
                style={{
                  height: DimensionHelper.hp("25%"),
                  width: "100%",
                  borderRadius: 20,
                  backgroundColor: Colors.backgroundCard,
                  justifyContent: "center",
                  alignItems: "center"
                }}>
                <Icon
                  name={isVideo ? "play-circle-outline" : "image"}
                  size={DimensionHelper.wp("4%")}
                  color="rgba(255,255,255,0.5)"
                />
              </View>
            )}
            {isVideo && file.thumbnail && (
              <View
                style={{
                  position: "absolute",
                  top: 0,
                  start: 0,
                  end: 0,
                  bottom: 0,
                  justifyContent: "center",
                  alignItems: "center"
                }}>
                <View
                  style={{
                    backgroundColor: "rgba(0,0,0,0.5)",
                    borderRadius: 30,
                    padding: 8
                  }}>
                  <Icon
                    name="play-arrow"
                    size={DimensionHelper.wp("3%")}
                    color="#fff"
                  />
                </View>
              </View>
            )}
          </View>
          <Text
            style={{
              color: "#fff",
              fontSize: Typography.labelMedium,
              marginTop: DimensionHelper.hp("1%"),
              textAlign: "center"
            }}
            numberOfLines={2}
            ellipsizeMode="tail">
            {file.title}
          </Text>
          <Text
            style={{
              color: "rgba(255,255,255,0.5)",
              fontSize: Typography.labelSmall,
              textAlign: "center"
            }}>
            {isVideo ? t("contentBrowser.fileType.video") : t("contentBrowser.fileType.image")}
          </Text>
        </View>
      </TouchableHighlight>
    );
  };

  const getCard = (data: { item: ContentItem; index: number }) => {
    const item = data.item;
    if (isContentFolder(item)) {
      return getFolderCard(item, data.index);
    } else {
      return getFileCard(item as ContentFile, data.index);
    }
  };

  const getCards = () => {
    if (loading) {
      const skeletonData = Array.from({ length: 6 }, (_, i) => ({ id: `skeleton-${i}` }));
      return (
        <View style={styles.list}>
          <FlatList
            data={skeletonData}
            numColumns={3}
            keyExtractor={item => item.id}
            contentContainerStyle={{ paddingVertical: DimensionHelper.hp("2%") }}
            renderItem={() => (
              <View style={{ ...styles.item, padding: 10 }}>
                <SkeletonCard width="100%" height={DimensionHelper.hp("25%")} />
              </View>
            )}
          />
        </View>
      );
    }

    if (membershipLapsed) {
      return <EmptyState icon="lock-outline" message={t("contentBrowser.membershipLapsed", "Your membership has lapsed")} subMessage={t("contentBrowser.membershipLapsedSub", "Renew your membership to browse the catalog. Previously downloaded lessons are still available in Downloads.")} />;
    }
    if (loadFailed) {
      return <EmptyState icon="wifi-off" message={t("contentBrowser.loadFailed", "Couldn't load lessons")} subMessage={t("contentBrowser.loadFailedSub", "Check the internet connection, then try again.")} actionLabel={t("common.retry", "Retry")} onAction={() => { failCountRef.current = 0; loadData(); }} />;
    }

    if (items.length === 0) {
      return <EmptyState icon="folder-open" message={t("contentBrowser.noContent")} subMessage={t("contentBrowser.tryDifferentFolder")} />;
    }

    const savedIndex = CachedData.lastFocusedIndex[screenKey];
    // FlatList initialScrollIndex works on rows, so divide by numColumns
    const initialRow = savedIndex !== undefined ? Math.floor(savedIndex / 3) : undefined;

    return (
      <View style={styles.list}>
        <FlatList
          ref={listRef}
          data={items}
          numColumns={3}
          renderItem={getCard}
          keyExtractor={item => item.id}
          // Room above the first row and below the last so a focused card's 3% grow and white ring
          // aren't clipped by the list edges (Today's gets the same room from padding around its cards).
          contentContainerStyle={{ paddingVertical: DimensionHelper.hp("2%") }}
          initialScrollIndex={initialRow}
          getItemLayout={(_data, idx) => ({
            length: DimensionHelper.hp("35%"),
            offset: DimensionHelper.hp("2%") + DimensionHelper.hp("35%") * idx,
            index: idx
          })}
        />
      </View>
    );
  };

  const handleBack = () => {
    if (visibleStack.length > 0) {
      // Go up one level
      const newStack = folderStack.slice(0, -1);
      if (newStack.length === 0) {
        // Return to root
        props.navigateTo("contentBrowser", {
          providerId: props.providerId,
          folderStack: []
        });
      } else {
        props.navigateTo("contentBrowser", {
          providerId: props.providerId,
          folderStack: newStack
        });
      }
    } else {
      // At root level, expand sidebar
      props.sidebarState(true);
    }
  };

  const init = () => {
    CachedData.activeProvider = props.providerId;
    initialFocusSet.current = false;
    CachedData.preventSidebarExpand = true;
    props.sidebarState(false);
    loadData();
    const backHandler = BackHandler.addEventListener("hardwareBackPress", () => {
      handleBack();
      return true;
    });
    return () => backHandler.remove();
  };

  useEffect(init, [currentFolder?.id, props.providerId]);

  // Top level shows school types named from the site's /info. When a refresh changes them
  // (renamed, added, hidden), reload so Browse matches Today's Lesson without leaving the screen.
  useEffect(() => {
    if (currentFolder) return;
    return SiteInfo.subscribe(() => { loadData(); });
  }, [currentFolder?.id, props.providerId]);

  // Refresh proactively when the app returns to the foreground, so a
  // stale connection from being backgrounded doesn't leave Browse showing
  // outdated data or a doomed first request.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", nextState => {
      if (nextState === "active") {
        loadData();
      }
    });
    return () => subscription.remove();
  }, [currentFolder?.id, props.providerId]);

  // Root level (no folder drilled into yet) shows a generic "Browse All
  // Lessons" heading instead of the provider's display name, per client
  // request — sub-folder screens still show their own titles below.
  let headerText = t("contentBrowser.browseAllLessons", "Browse All Lessons");
  if (currentFolder && visibleStack.length > 0) {
    headerText = displayTitle(currentFolder.title);
  }

  const breadcrumbs = [provider?.name || t("contentBrowser.header"), ...visibleStack.map(f => displayTitle(f.title))];

  return (
    <View style={{ ...Styles.menuScreen }} testID={`content-browser-root-${currentFolder?.id || "root"}`}>
      <MenuHeader headerText={headerText} />
      {visibleStack.length > 0 && (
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
          {(currentFolder as any)?.lessonNumber && (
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
                {t("contentBrowser.lessonNumber", "Lesson {{number}}", { number: (currentFolder as any).lessonNumber })}
              </Text>
            </View>
          )}
        </View>
      )}
      <View style={{ ...Styles.menuWrapper, flex: 90 }}>{getCards()}</View>
      {fetching && (
        <View
          testID="cb-fetching-overlay"
          style={{
            position: "absolute",
            top: 0,
            start: 0,
            end: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.65)",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 10
          }}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={{ color: Colors.textPrimary, fontSize: Typography.bodySmall, marginTop: DimensionHelper.hp("2%") }}>
            {t("contentBrowser.loadingContent")}
          </Text>
        </View>
      )}
    </View>
  );
};
