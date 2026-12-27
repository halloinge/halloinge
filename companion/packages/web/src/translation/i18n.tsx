import i18n, { type BackendModule } from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";

type Messages = Record<string, string>;
const generated = import.meta.glob<Messages>("./generated/*.json", { import: "default" });
const overrides = import.meta.glob<Messages>("./*.json", { import: "default" });

// Vite bundles each local dictionary separately. Only load the selected language.
const localResources: BackendModule = {
  type: "backend",
  init() {},
  read(language, _namespace, done) {
    const load = generated[`./generated/${language}.json`];
    if (!load) return done(null, {});
    Promise.all([load(), overrides[`./${language}.json`]?.()]).then(
      ([messages, custom]) => done(null, { ...messages, ...custom }),
      (error) => done(error, false),
    );
  },
};

i18n.on("languageChanged", (language) => {
  if (typeof document !== "undefined") document.documentElement.lang = language;
});

i18n.use(LanguageDetector).use(localResources).use(initReactI18next).init({
  detection: {
    convertDetectedLanguage: (lng: string) => {
      const language = lng.toLowerCase().split(/[-_]/)[0];
      if (language === "sv") return "se";
      if (language === "cs") return "cz";
      return language.length === 2 ? language : "en";
    },
  },
  fallbackLng: false,
  debug: import.meta.env.DEV,
  saveMissing: false,
  ns: ["pwa"],
  defaultNS: "pwa",
  keySeparator: false,
  interpolation: { escapeValue: false },
});

export default i18n;
