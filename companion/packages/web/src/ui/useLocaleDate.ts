import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { cs, de, enGB, et, fr, nl, sv } from "date-fns/locale";

const locales = { cs, cz: cs, de, en: enGB, et, fr, nl, se: sv, sv };

export function useLocaleDate() {
  const { i18n } = useTranslation();
  const language = i18n.language?.toLowerCase().split(/[-_]/)[0];
  const locale = locales[language as keyof typeof locales] ?? enGB;
  return useMemo(() => ({ locale }), [locale]);
}
