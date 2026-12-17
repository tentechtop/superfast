const fs=require('node:fs'),p='packages/wallet-ui/src/AgentWorkPanel.tsx';let s=fs.readFileSync(p,'utf8');
s=s.replace("import { useState }", "import { useMemo, useState }");
s=s.replace("import { agentColors as c } from './agentTheme';", "import { agentColors, type WalletAppearance } from './agentTheme';\nimport { colors as studioColors } from './theme';\nimport { AgentWalletActionCards } from './AgentWalletActionCards';");
s=s.replace("export function WorkSources({ sources }: { sources: Source[] }) {", "export function WorkSources({ sources, appearance = 'agent' }: { sources: Source[]; appearance?: WalletAppearance }) {\n  const palette = appearance === 'agent' ? agentColors : studioColors;\n  const styles = useMemo(() => createStyles(palette), [palette]);");
s=s.replace("export function AgentWorkPanel({ chat }: { chat: AiChatView }) {", "export function AgentWorkPanel({ chat, appearance = 'agent' }: { chat: AiChatView; appearance?: WalletAppearance }) {\n  const palette = appearance === 'agent' ? agentColors : studioColors;\n  const styles = useMemo(() => createStyles(palette), [palette]);");
s=s.replaceAll('appearance="agent"','appearance={appearance}');
s=s.replace("completed: '已完成'", "completed: '回复已结束'");
s=s.replace('  const labels = {', '  const walletActions = tasks.flatMap(t => t.walletActions ?? []);\n  const labels = {');
const anchor='      <Pressable\n        accessibilityRole="button"';const at=s.indexOf(anchor,s.indexOf('export function AgentWorkPanel'));
if(at<0)throw Error('panel anchor');
s=s.slice(0,at)+`      <AgentWalletActionCards actions={walletActions} disabled={disabled} appearance={appearance}
        onOpen={chat.work.openWallet} onInspect={chat.work.inspectWalletAction}
        onCancel={id => { const action = walletActions.find(a => a.id === id); if (action) chat.work.cancelWalletAction(action.taskId, id); }}
        onResume={id => { const action = walletActions.find(a => a.id === id); if (action) chat.work.resumeWalletAction(action.taskId, id); }} />
`+s.slice(at);
s=s.replace('{!data && <Text style={styles.muted}>本机资料尚未读取</Text>}', '{!data && <><Text style={styles.muted}>本机资料尚未读取</Text><Button appearance={appearance} label="重新读取" secondary disabled={disabled} onPress={chat.work.reload} /></>}');
s=s.replace('<WorkSources sources={task.sources} />','<WorkSources sources={task.sources} appearance={appearance} />');
s=s.replace('const styles = StyleSheet.create({','const createStyles = (c: typeof agentColors | typeof studioColors) => StyleSheet.create({');
fs.writeFileSync(p,s);console.log('Wallet action cards visible outside fold;shared work UI preserves Studio/Agent themes');
