import i18n from 'i18next';
export declare const fetchLocale: (locale: any) => Promise<any>;
export declare const I18N_NS = "translations";
export declare const addResourceBundle: (locale: string) => Promise<void>;
export declare const changeLanguage: (locale: string) => void;
export default i18n;
