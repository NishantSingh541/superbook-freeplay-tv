import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import * as Localization from "expo-localization";
import en from "./locales/en.json";
import { getActiveSite } from "../sites";
import { resolveLanguage } from "./LanguageResolver";
import { rtlText } from "../helpers/TextDirection";

// A7: the TV's languages (full tags, in preference order), limited to what the
// active site offers. At launch the US site offers only "en", so every TV gets en.
const site = getActiveSite();
const deviceLocales = Localization.getLocales();
export const appLanguage = resolveLanguage(deviceLocales, site.appLanguages);
console.log(`[i18n] language=${appLanguage} device=${deviceLocales.map(l => l.languageTag).join(",") || "?"} site=${site.id} offers=${site.appLanguages.join(",")}`);

// Only English ships until translations arrive; other languages fall back to it
// key by key. Add a language here together with its sites.json entry.
// A8: translated text in a right-to-left language reads right to left even when it starts with a
// Latin word (e.g. a brand name). English strings are returned unchanged.
i18n.use({ type: "postProcessor", name: "rtlText", process: (value: string) => rtlText(value) } as any);

i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: appLanguage,
  fallbackLng: "en",
  interpolation: { escapeValue: false },
  postProcess: ["rtlText"],
  react: { useSuspense: false }
});

export default i18n;
