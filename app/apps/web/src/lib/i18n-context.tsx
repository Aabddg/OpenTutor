"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { type Locale, DEFAULT_LOCALE, setLocale as setI18nLocale, t as rawT, tf as rawTF } from "./i18n";

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string) => string;
  tf: (key: string, vars?: Record<string, string | number | null | undefined>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function LocaleProvider({
  children,
  initialLocale = DEFAULT_LOCALE,
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  useEffect(() => {
    setI18nLocale(locale);
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((newLocale: Locale) => {
    setI18nLocale(newLocale);
    document.documentElement.lang = newLocale;
    setLocaleState(newLocale);
  }, []);

  const t = useCallback((key: string) => rawT(key, locale), [locale]);

  const tf = useCallback(
    (key: string, vars?: Record<string, string | number | null | undefined>) => rawTF(key, vars, locale),
    [locale],
  );

  return (
    <I18nContext.Provider value={{ locale, setLocale, t, tf }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useT() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useT must be used inside <LocaleProvider>");
  return ctx.t;
}

export function useLocale() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useLocale must be used inside <LocaleProvider>");
  return { locale: ctx.locale, setLocale: ctx.setLocale };
}

export function useTF() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useTF must be used inside <LocaleProvider>");
  return ctx.tf;
}
