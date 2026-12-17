import { Account } from 'background/service/preference';
declare class BaseController {
    getCurrentAccount: () => Promise<Account | null>;
    syncGetCurrentAccount: () => Account | null;
    getAccounts: () => Promise<{
        address: string;
        type: string;
        brandName: string;
    }[]>;
}
export default BaseController;
