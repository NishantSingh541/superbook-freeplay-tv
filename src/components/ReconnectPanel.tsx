import React, { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Icon from "react-native-vector-icons/MaterialIcons";
import { useTranslation } from "react-i18next";
import { DimensionHelper } from "../helpers/DimensionHelper";
import { Colors } from "../helpers";

type Props = {
  onReconnect: () => void;
  onOpenDownloads: () => void;
};

const RED = "#ef4444";

const PanelButton = ({ label, onPress, primary, preferred, testID }: {
  label: string; onPress: () => void; primary?: boolean; preferred?: boolean; testID?: string;
}) => {
  const [focused, setFocused] = useState(false);
  return (
    <TouchableOpacity
      testID={testID}
      activeOpacity={0.85}
      hasTVPreferredFocus={preferred}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={{
        marginHorizontal: DimensionHelper.wp("0.6%"),
        paddingVertical: DimensionHelper.hp("1.6%"),
        paddingHorizontal: DimensionHelper.wp("2.2%"),
        borderRadius: 999,
        borderWidth: 2,
        borderColor: focused ? "#FFFFFF" : primary ? RED : "rgba(255,255,255,0.3)",
        backgroundColor: focused ? "#FFFFFF" : primary ? RED : "transparent",
        transform: [{ scale: focused ? 1.06 : 1 }]
      }}>
      <Text style={{ color: focused ? "#0f141e" : "#FFFFFF", fontSize: DimensionHelper.wp("1.4%"), fontWeight: "700" }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
};

/**
 * Shown over Today's Lesson / Browse when the server no longer accepts this TV's
 * sign-in (HTTP 401), instead of empty "No content" screens.
 */
export const ReconnectPanel = ({ onReconnect, onOpenDownloads }: Props) => {
  const { t } = useTranslation();
  const c: any = Colors;
  const bg = c.background ?? "#0f141e";
  const textSecondary = c.textSecondary ?? "#94a3b8";

  return (
    <View
      testID="reconnect-panel"
      style={{
        position: "absolute",
        top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: bg,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: DimensionHelper.wp("8%"),
        zIndex: 900,
        elevation: 9
      }}>
      <View
        style={{
          width: DimensionHelper.hp("12%"),
          height: DimensionHelper.hp("12%"),
          borderRadius: DimensionHelper.hp("6%"),
          backgroundColor: "rgba(239,68,68,0.15)",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: DimensionHelper.hp("3%")
        }}>
        <Icon name="link-off" size={DimensionHelper.hp("6%")} color={RED} />
      </View>
      <Text style={{ color: "#FFFFFF", fontSize: DimensionHelper.wp("2.2%"), fontWeight: "700", textAlign: "center" }}>
        {t("reconnect.title", "This TV needs to reconnect")}
      </Text>
      <Text style={{ color: textSecondary, fontSize: DimensionHelper.wp("1.35%"), textAlign: "center", marginTop: DimensionHelper.hp("1.5%"), lineHeight: DimensionHelper.wp("2%") }}>
        {t("reconnect.message", "The sign-in for this TV is no longer valid, so new lessons can't be loaded. Reconnect to sign in again. Lessons already downloaded still play from Downloads.")}
      </Text>
      <View style={{ flexDirection: "row", marginTop: DimensionHelper.hp("4%") }}>
        <PanelButton testID="reconnect-button" label={t("reconnect.button", "Reconnect")} onPress={onReconnect} primary preferred />
        <PanelButton testID="reconnect-downloads" label={t("reconnect.downloads", "Go to Downloads")} onPress={onOpenDownloads} />
      </View>
    </View>
  );
};
