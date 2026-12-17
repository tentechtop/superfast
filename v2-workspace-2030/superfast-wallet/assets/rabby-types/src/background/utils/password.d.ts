/**
 * Encrypt data with password
 * @param param
 * @param param.data data to be encrypted
 * @param param.password (Optional) if not provided, will use the password from session
 * @returns
 */
export declare const passwordEncrypt: ({ data, password, persisted, }: {
    data: any;
    password?: string | null | undefined;
    persisted?: boolean | undefined;
}) => Promise<string>;
/**
 * Decrypt data with password
 * @param param
 * @param param.encryptedData encrypted data, should be a string
 * @param param.password (Optional) if not provided, will use the password from session
 * @returns
 */
export declare const passwordDecrypt: ({ encryptedData, password, persisted, }: {
    encryptedData: string;
    password?: string | null | undefined;
    persisted?: boolean | undefined;
}) => Promise<unknown>;
export declare const passwordClearKey: () => Promise<void>;
