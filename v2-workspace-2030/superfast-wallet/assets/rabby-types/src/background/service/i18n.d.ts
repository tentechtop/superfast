import i18n from 'i18next';
export declare const fetchLocale: (locale: any) => Promise<Record<string, {
    message: string;
    description: string;
}>>;
export declare const I18N_NS = "translations";
export declare const addResourceBundle: (locale: string) => Promise<void>;
export default i18n;
