import { Chain } from '@/types/chain';
import { ethers } from 'ethers';
import _abiCoder from 'web3-eth-abi';
import { Account } from '../service/preference';
export declare const web3AbiCoder: _abiCoder.AbiCoder;
export declare const getWeb3Provider: ({ chainServerId, account, }: {
    chainServerId: string;
    account?: Account | null | undefined;
}) => Promise<ethers.providers.Web3Provider>;
export declare const broadcastChainChanged: ({ origin, chain, }: {
    origin: string;
    chain: Chain;
}) => void;
