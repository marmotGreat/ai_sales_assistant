"use client";

import { useEffect, useState } from "react";
import { Brand } from "./Brand";
import { DemoVideo } from "./DemoVideo";
import { Language } from "./Language";
import { demoVideoLabel, locales, LocaleContext, rememberLocale, siteLocale, type Locale } from "./model";
import styles from "./ProductTour.module.css";

const tourLocalePreference = "lx-product-tour-locale";

export function PublicProductTour() {
  const [locale, setLocale] = useState<Locale>("en");
  useEffect(() => {
    const read = () => setLocale(siteLocale(new URLSearchParams(location.search).get("lang"), tourLocalePreference));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = demoVideoLabel[locales.indexOf(locale)] + " · AI Sale Agent";
  }, [locale]);
  function choose(next: Locale) {
    const url = new URL(location.href);
    url.searchParams.set("lang", next);
    history.replaceState(history.state, "", url);
    rememberLocale(next, tourLocalePreference);
    setLocale(next);
  }
  return <LocaleContext.Provider value={locale}><div className="studio" lang={locale}>
    <header className={styles.publicHeader}><Brand wordmark="Sale Agent"/><Language value={locale} onChange={choose}/></header>
    <DemoVideo/>
  </div></LocaleContext.Provider>;
}
