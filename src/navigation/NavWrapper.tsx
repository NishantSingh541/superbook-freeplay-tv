import { DimensionHelper } from "../helpers/DimensionHelper";
import { isRtl } from "../helpers/LayoutDirection";
import {
  Animated,
  Easing,
  View,
  findNodeHandle,
  useTVEventHandler
} from "react-native";

import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CachedData, Styles, Colors, ProviderSettingsHelper } from "../helpers";
import { SoundHelper } from "../helpers/SoundHelper";
import { NavItem } from "./NavItem";
import { getProvider } from "../providers";
import { isLocked, lockedProviderId } from "../branding";
import { ProviderAuthHelper } from "../helpers";
import { FreePlayLogo } from "../components";
import { StorageWarningBanner } from "../components/StorageWarningBanner";
import { ReconnectPanel } from "../components/ReconnectPanel";
import { AuthStatus } from "../helpers/AuthStatus";

// Watch every Superbook API response for 401 (sign-in no longer valid).
AuthStatus.installFetchWatcher();
import { ScheduledLessonDialogHost } from "../components/ScheduledLessonDialog";

type Props = {
  screen: React.JSX.Element;
  navigateTo(page: string, data?: any): void;
  sidebarState: (state: boolean) => void;
  sidebarExpanded?: boolean;
};

export const NavWrapper = (props: Props) => {
  const { t } = useTranslation();
  const _browseRef = useRef(null);
  const planRef = useRef(null);
  const cbnTodayRef = useRef(null);
  const downloadsRef = useRef(null);
  const providersRef = useRef(null);
  const providerRefs = useRef<{[key: string]: any}>({});
  const recentlyCollapsed = useRef(false);
  const sidebarMounted = useRef(false);
  const lastScreenRef = useRef(CachedData.currentScreen);
  const lastLeftAtRef = useRef(0);
  const [authExpired, setAuthExpired] = useState(AuthStatus.expired);
  useEffect(() => AuthStatus.subscribe(setAuthExpired), []);
  // Screens that need the server; Downloads, Account and pairing stay usable.
  const reconnectScreens = ["cbnToday", "contentBrowser", "planDownload"];
  // Time of the last D-pad LEFT press. The sidebar only opens from focus if LEFT was just pressed.
  const lastLeftPressAtRef = useRef(0);

  const fullScreenModeScreens = ["planDownload"];
  const isFullScreenMode = fullScreenModeScreens.includes(CachedData.currentScreen);

  const getTargetWidth = () => {
    if (props.sidebarExpanded) return 22;
    return isFullScreenMode ? 0 : 8;
  };

  const animatedWidth = useRef(
    new Animated.Value(getTargetWidth())
  ).current;

  const animatedWidthPercent = animatedWidth.interpolate({
    inputRange: [0, 8, 22],
    outputRange: ["0%", "8%", "22%"]
  });

  useEffect(() => {
    if (lastScreenRef.current !== CachedData.currentScreen) {
      lastScreenRef.current = CachedData.currentScreen;
      CachedData.cardFocused = false;
      CachedData.cardAtLeftEdge = true;
    }
    if (props.sidebarExpanded && CachedData.currentScreen) highlightTab(CachedData.currentScreen);

    // Track when sidebar is collapsed to prevent immediate re-expansion from focus events
    if (!props.sidebarExpanded) {
      recentlyCollapsed.current = true;
      setTimeout(() => { recentlyCollapsed.current = false; }, 500);
    }

    // Subtle audio cue on user-initiated open/close (skip the initial mount)
    if (sidebarMounted.current) {
      SoundHelper.playWhoosh();
    } else {
      sidebarMounted.current = true;
    }

    Animated.timing(animatedWidth, {
      toValue: getTargetWidth(),
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false
    }).start();
  }, [props.sidebarExpanded, CachedData.currentScreen]);

  // Wrapper for sidebarState that respects navigation/loading state
  const handleSidebarExpand = (state: boolean) => {
    // Don't auto-expand via focus on content browser screen or while loading
    if (state && (
      recentlyCollapsed.current ||
      CachedData.preventSidebarExpand ||
      CachedData.currentScreen === "contentBrowser" ||
      // Focus landed on the sidebar by itself (e.g. a screen is still loading): don't open it.
      Date.now() - lastLeftPressAtRef.current > 1500
    )) return;
    props.sidebarState(state);
  };

  const handleClick = (id: string) => {
    props.navigateTo(id);
  };

  // TV-specific: useTVEventHandler catches DPAD events reliably on TV platforms
  const tvEventHandler = (evt: any) => {
    const eventType = evt && (evt.eventType || evt.eventName || evt.type);
    const keyCode = evt && (evt.keyCode || evt.which);
    const pressedRight = eventType === "right" || keyCode === 22;
    const pressedLeft = eventType === "left" || keyCode === 21;
    // A11: the sidebar sits on the start side (left in LTR, right in RTL). "isLeft" below means
    // "toward the sidebar" and "isRight" "away from it", so the same logic works both ways.
    const isRight = isRtl() ? pressedLeft : pressedRight;
    const isLeft = isRtl() ? pressedRight : pressedLeft;

    if (isRight && props.sidebarExpanded) {
      props.sidebarState(false);
    }
    // Explicitly handle LEFT navigation to open sidebar
    if (isLeft) {
      lastLeftPressAtRef.current = Date.now();
      console.log(`[TVEvent] left action=${evt && evt.eventKeyAction} cardFocused=${CachedData.cardFocused} leftEdge=${CachedData.cardAtLeftEdge}`);
    }
    if (isLeft && !props.sidebarExpanded) {
      const now = Date.now();
      // One press = a key-down and a key-up event. By the time the second arrives, focus has already
      // moved onto the left-most card, which looked like "LEFT pressed on the left-most card".
      if (now - lastLeftAtRef.current < 350) return;
      lastLeftAtRef.current = now;
      if (!CachedData.cardFocused) {
        props.sidebarState(true);
      } else {
        setTimeout(() => {
          // This press moved focus between cards: keep the sidebar closed.
          if (CachedData.cardFocusChangedAt >= now - 250) return;
          // Otherwise LEFT was pressed on a card in the left-most column: open the sidebar.
          if (CachedData.cardAtLeftEdge || !CachedData.cardFocused) props.sidebarState(true);
        }, 150);
      }
    }
  };
  useTVEventHandler(tvEventHandler as any);

  const logoSize = props.sidebarExpanded ? "medium" : "small";
  const showLogoText = props.sidebarExpanded;

  let highlightedItem = "browse";
  const highlightTab = (tab: string) => {
    switch (tab) {
      case "planDownload":
      case "planPairing":
      case "player":
        highlightedItem = "plan";
        break;
      case "cbnToday":
        highlightedItem = "cbnToday";
        break;
      case "providers":
      case "providerSettings":
      case "providerDeviceAuth":
      case "providerOAuth":
      case "providerFormLogin":
        highlightedItem = "providers";
        break;
      case "contentBrowser":
        highlightedItem = CachedData.activeProvider || "provider";
        break;
      case "downloads":
        highlightedItem = "downloads";
        break;
    }
  };
  highlightTab(CachedData.currentScreen);

  // Get connected providers for nav items, hiding any whose Library toggle is off
  const connectedProviders = (CachedData.connectedProviders || []).filter(id => ProviderSettingsHelper.getLibraryEnabledSync(id));

  // Show "Today's Plan" when the device is paired AND that provider can resolve a current plan
  const pairedProvider = CachedData.providerId ? getProvider(CachedData.providerId) : null;
  const showPlanNav = !!(CachedData.providerId && pairedProvider?.getCurrentPlan);
  // Show "Today's Lesson" when a connected provider supports category-based daily scheduling (e.g. CBN)
  const cbnTodayProviderId = connectedProviders.find(id => getProvider(id)?.getTodayLesson);
  const showCbnTodayNav = !!cbnTodayProviderId;

  const getContent = () => (
    <View
      style={{
        display: "flex",
        flexDirection: "column",
        height: DimensionHelper.hp("100%"),
        width: "100%"
      }}
      accessible={true}>
      <View style={{ flex: 1 }}>
        <View
          style={{
            height: DimensionHelper.hp("8%"),
            maxWidth: "90%",
            alignSelf: "center",
            marginTop: DimensionHelper.hp("1%"),
            justifyContent: "center"
          }}>
          <FreePlayLogo size={logoSize} showText={showLogoText} />
        </View>
        {/* Today's Plan — only visible when device is paired to a schedule */}
        {showPlanNav && (
          <NavItem
            testID="nav-item-plan"
            icon={"event"}
            text={t("nav.plan")}
            expanded={props.sidebarExpanded}
            setExpanded={handleSidebarExpand}
            selected={highlightedItem === "plan"}
            onPress={() => handleClick("planDownload")}
            ref={planRef}
            nextFocusDown={
              showCbnTodayNav
                ? findNodeHandle(cbnTodayRef.current)
                : connectedProviders.length > 0
                  ? findNodeHandle(providerRefs.current[connectedProviders[0]])
                  : findNodeHandle(downloadsRef.current)
            }
          />
        )}
        {/* Today's Lesson — only visible when a connected provider supports daily category scheduling */}
        {showCbnTodayNav && (
          <NavItem
            testID="nav-item-cbn-today"
            icon={"today"}
            text={t("nav.todayLesson", "Today's Lesson")}
            expanded={props.sidebarExpanded}
            setExpanded={handleSidebarExpand}
            selected={highlightedItem === "cbnToday"}
            onPress={() => props.navigateTo("cbnToday", { providerId: cbnTodayProviderId })}
            ref={cbnTodayRef}
            nextFocusUp={showPlanNav ? findNodeHandle(planRef.current) : undefined}
            nextFocusDown={
              connectedProviders.length > 0
                ? findNodeHandle(providerRefs.current[connectedProviders[0]])
                : findNodeHandle(downloadsRef.current)
            }
          />
        )}
        {connectedProviders.map((providerId: string, index: number) => {
          const provider = getProvider(providerId);
          if (!provider) return null;

          // Determine focus targets
          const prevRef = index === 0
            ? (showCbnTodayNav ? cbnTodayRef.current : (showPlanNav ? planRef.current : null))
            : providerRefs.current[connectedProviders[index - 1]];
          const nextRef = index === connectedProviders.length - 1 ? downloadsRef.current : providerRefs.current[connectedProviders[index + 1]];

          return (
            <NavItem
              key={providerId}
              testID={`nav-item-provider-${providerId}`}
              icon={"search"}
              text={t("nav.browse", "Browse")}
              expanded={props.sidebarExpanded}
              setExpanded={handleSidebarExpand}
              selected={highlightedItem === providerId}
              onPress={() => {
                CachedData.activeProvider = providerId;
                props.navigateTo("contentBrowser", { providerId, folderStack: [] });
              }}
              ref={(el: any) => { providerRefs.current[providerId] = el; }}
              nextFocusUp={prevRef ? findNodeHandle(prevRef) : undefined}
              nextFocusDown={findNodeHandle(nextRef)}
            />
          );
        })}
      </View>
      <View style={{ marginBottom: DimensionHelper.hp("2%") }}>
        <NavItem
          testID="nav-item-downloads"
          icon={"file-download"}
          text={t("nav.downloads")}
          expanded={props.sidebarExpanded}
          setExpanded={handleSidebarExpand}
          selected={highlightedItem === "downloads"}
          onPress={() => {
            handleClick("downloads");
          }}
          ref={downloadsRef}
          nextFocusUp={
            connectedProviders.length > 0
              ? findNodeHandle(providerRefs.current[connectedProviders[connectedProviders.length - 1]])
              : undefined
          }
          nextFocusDown={isLocked ? undefined : findNodeHandle(providersRef.current)}
        />
        {!isLocked && (
          <NavItem
            testID="nav-item-providers"
            icon={"extension"}
            text={t("nav.providers")}
            expanded={props.sidebarExpanded}
            setExpanded={handleSidebarExpand}
            selected={highlightedItem === "providers"}
            onPress={() => {
              (async () => {
                const targetId = lockedProviderId || "cbn";
                const connected = await ProviderAuthHelper.isConnected(targetId);
                if (connected) {
                  props.navigateTo("providerSettings", { providerId: targetId });
                } else {
                  const p = getProvider(targetId);
                  const authType = p?.authTypes?.[0];
                  const authScreen = authType === "oauth_pkce" ? "providerOAuth"
                    : authType === "form_login" ? "providerFormLogin"
                      : "providerDeviceAuth";
                  props.navigateTo(authScreen, { providerId: targetId });
                }
              })();
            }}
            ref={providersRef}
            nextFocusUp={findNodeHandle(downloadsRef.current)}
          />
        )}
      </View>
    </View>
  );

  const sidebarHidden = isFullScreenMode && !props.sidebarExpanded;

  // Accent line opacity: visible when collapsed, hidden when expanded or fully hidden
  const accentOpacity = useRef(new Animated.Value(props.sidebarExpanded ? 0 : 1)).current;

  useEffect(() => {
    Animated.timing(accentOpacity, {
      toValue: props.sidebarExpanded || sidebarHidden ? 0 : 1,
      duration: 200,
      useNativeDriver: false
    }).start();
  }, [props.sidebarExpanded, sidebarHidden]);

  return (
    <View style={{ display: "flex", flexDirection: "row" }}>
      <Animated.View
        style={{
          width: animatedWidthPercent,
          paddingTop: DimensionHelper.hp("0.5%"),
          backgroundColor: Styles.navAccent.backgroundColor,
          overflow: "hidden"
        }}>
        {!sidebarHidden && getContent()}
      </Animated.View>
      {/* Accent line indicating the sidebar is interactive */}
      <Animated.View
        style={{
          width: 2,
          height: DimensionHelper.hp("100%"),
          backgroundColor: Colors.primary,
          opacity: accentOpacity
        }}
      />
      <View
        style={{
          flex: 1,
          alignItems: "flex-start",
          height: DimensionHelper.hp("100%")
        }}>
        <View
          style={{
            flex: 1,
            width: "100%",
            height: DimensionHelper.hp("100%"),
            backgroundColor: "transparent"
          }}>
          {props.screen}
          {authExpired && reconnectScreens.includes(CachedData.currentScreen) && (
            <ReconnectPanel
              onReconnect={() => props.navigateTo("providerDeviceAuth", { providerId: "cbn" })}
              onOpenDownloads={() => props.navigateTo("downloads")}
            />
          )}
          {CachedData.currentScreen !== "player" && <StorageWarningBanner />}
          <ScheduledLessonDialogHost />
        </View>
      </View>
    </View>
  );
};
