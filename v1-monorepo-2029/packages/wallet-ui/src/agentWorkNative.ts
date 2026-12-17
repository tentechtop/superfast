import { NativeModules } from 'react-native';
import { AiClientError } from './aiClient';
import { parseAgentData, requirePublicData, type AgentData } from './agentWork';
type Port = {
  readAgentData(): Promise<string | null>;
  writeAgentData(expected: number, json: string): Promise<void>;
};
function port(): Port {
  const p = NativeModules.SuperfastAiAccess as Port | undefined;
  if (!p?.readAgentData || !p.writeAgentData) throw new AiClientError('UNAVAILABLE');
  return p;
}
export async function readAgentData(): Promise<AgentData> {
  try {
    return parseAgentData(await port().readAgentData());
  } catch {
    throw new AiClientError('UNAVAILABLE');
  }
}
export async function writeAgentData(expected: number, next: AgentData): Promise<AgentData> {
  try {
    if (!Number.isSafeInteger(expected) || expected < 0 || expected >= Number.MAX_SAFE_INTEGER)
      throw new AiClientError('UNAVAILABLE');
    const value: AgentData = { ...next, revision: expected + 1 };
    requirePublicData(value);
    const text = JSON.stringify(value);
    parseAgentData(text);
    await port().writeAgentData(expected, text);
    return value;
  } catch {
    throw new AiClientError('UNAVAILABLE');
  }
}
