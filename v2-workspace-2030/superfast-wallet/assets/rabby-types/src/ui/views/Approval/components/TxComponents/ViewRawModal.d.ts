import { ExplainTxResponse } from '@/background/service/openapi';
interface ContentProps {
    abi?: ExplainTxResponse['abi_str'];
    raw: Record<string, string | number>;
}
declare const ViewRawModal: {
    (): null;
    open({ raw, abi }: ContentProps): void;
};
export default ViewRawModal;
