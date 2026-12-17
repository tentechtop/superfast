import { TypeKeyringGroup } from '../ManageAddress/hooks';
export declare const UseSeedPhrase: () => {
    seedPhraseList: TypeKeyringGroup[];
    handleAddSeedPhraseAddress: (publicKey: string) => Promise<void>;
};
export declare const useHadSeedPhrase: () => boolean;
