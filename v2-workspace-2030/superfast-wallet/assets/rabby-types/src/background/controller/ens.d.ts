import { ethers } from 'ethers';
export declare const getResolver: (name: string) => Promise<ethers.providers.Resolver>;
export declare const getEnsContentHash: (name: string) => Promise<string>;
