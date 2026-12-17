import { ContactBookItem } from 'background/service/contactBook';
import { RootModel } from '.';
interface ContactBookState {
    contactsByAddr: Record<string, ContactBookItem>;
}
export declare const contactBook: {
    name?: string | undefined;
    state: ContactBookState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        getContactBookAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<Record<string, ContactBookItem>>;
    };
} & {
    reducers: {
        setField(state: ContactBookState, payload: Partial<ContactBookState>): {
            contactsByAddr: Record<string, ContactBookItem>;
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<ContactBookState>;
}) & {
    selectors: (slice: import("@rematch/select").Slicer<ContactBookState, import("@rematch/core").RematchRootState<RootModel>>) => {
        allAddrs(): (state: import("@rematch/core").RematchRootState<RootModel>) => ContactBookItem[];
        allAliasAddrs(): (state: import("@rematch/core").RematchRootState<RootModel>) => ContactBookItem[];
        allContacts(): (state: import("@rematch/core").RematchRootState<RootModel>) => ContactBookItem[];
    };
};
export {};
