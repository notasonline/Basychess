import React, { createContext, useContext } from "react";
import type { AppLanguage } from "@basychess/shared";

interface I18nContextValue {
  lang: AppLanguage;
  isEn: boolean;
  tr: (pt: string, en: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "pt",
  isEn: false,
  tr: (pt) => pt,
});

export const I18nProvider: React.FC<{
  lang: AppLanguage;
  children: React.ReactNode;
}> = ({ lang, children }) => {
  const isEn = lang === "en";
  const tr = (pt: string, en: string) => (isEn ? en : pt);
  return (
    <I18nContext.Provider value={{ lang, isEn, tr }}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
