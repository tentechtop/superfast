import { PreferenceStore } from 'background/service/preference';
import { ContactBookStore } from 'background/service/contactBook';
declare const _default: {
    version: number;
    migrator(data: {
        preference: PreferenceStore | undefined;
        contactBook: ContactBookStore | undefined;
    }): Promise<{
        preference: PreferenceStore | undefined;
        contactBook: ContactBookStore | undefined;
    }>;
};
export default _default;
