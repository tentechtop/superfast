import { CollectionList } from '@rabby-wallet/rabby-api/dist/types';
export declare const useCollection: () => {
    isLoading: boolean;
    list: CollectionList[];
    starredList: CollectionList[];
    onToggleStar: (collection: CollectionList) => Promise<void>;
    checkStarred: (collection: CollectionList) => boolean;
};
