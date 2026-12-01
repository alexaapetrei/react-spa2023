import { createInstance } from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";

type Resources = Record<
  string,
  {
    translation: Record<string, string>;
  }
>;

interface LangLabels {
  ro: string;
  en: string;
  de: string;
  hu: string;
  [key: string]: string;
}

const languages = ["en", "ro", "de", "hu"];

const i18n = createInstance();

const loadTranslations = async () => {
  const resources: Resources = {};

  const translations = await Promise.all(
    languages.map(async (lang) => {
      const module = await import(`./locales/${lang}/tr.json`);
      return { lang, translation: module.default };
    })
  );

  for (const { lang, translation } of translations) {
    resources[lang] = { translation };
  }

  return resources;
};

export const i18nReady = loadTranslations().then((resources) =>
  i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      resources,
      fallbackLng: "ro",
      lng: localStorage.getItem("i18nLanguage") || "ro",
      interpolation: {
        escapeValue: false,
      },
      detection: {
        order: ["localStorage", "navigator"],
        caches: ["localStorage"],
      },
    })
);

i18n.on("languageChanged", (lng) => {
  localStorage.setItem("i18nLanguage", lng);
});

export const langs: LangLabels = {
  ro: "Română",
  en: "English",
  de: "Deutsch",
  hu: "Magyar",
};

export default i18n;
