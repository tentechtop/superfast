import { useMemo, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { agentColors, type WalletAppearance } from './agentTheme';
import { colors as studioColors } from './theme';
import { AgentWalletActionCards } from './AgentWalletActionCards';
import type { AiChatView } from './AiChatPanel';
import type { Source } from './agentWork';
import { safeSourceUrl } from './agentWork';
import { PagedText } from './PagedText';
import { Button } from './Button';

export function WorkSources({
  sources,
  appearance = 'agent',
}: {
  sources: Source[];
  appearance?: WalletAppearance;
}) {
  const palette = appearance === 'agent' ? agentColors : studioColors;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [failed, setFailed] = useState(false);
  if (!sources.length) return null;
  return (
    <View style={styles.group}>
      <Text style={styles.muted}>来源</Text>
      {sources.map((s) => (
        <Pressable
          key={s.url}
          accessibilityRole="link"
          accessibilityLabel={s.title + '，' + s.url}
          onPress={() => {
            if (safeSourceUrl(s.url)) void Linking.openURL(s.url).catch(() => setFailed(true));
          }}
          style={styles.link}
        >
          <Text style={styles.source}>{s.title}</Text>
          <Text style={styles.muted}>{s.url}</Text>
        </Pressable>
      ))}
      {failed && <Text style={styles.muted}>无法打开链接</Text>}
    </View>
  );
}
export function AgentWorkPanel({
  chat,
  appearance = 'agent',
}: {
  chat: AiChatView;
  appearance?: WalletAppearance;
}) {
  const palette = appearance === 'agent' ? agentColors : studioColors;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [open, setOpen] = useState(false);
  const [memoryId, setMemoryId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const data = chat.work.data;
  const disabled = chat.busy || !chat.foreground;
  const tasks = data?.tasks ?? [],
    memories = data?.memories ?? [];
  const pages = Math.max(1, Math.ceil(tasks.length / 10)),
    selected = Math.min(page, pages - 1);
  const walletActions = tasks.flatMap((t) => t.walletActions ?? []);
  const labels = {
    paused: '可继续',
    running: '可继续',
    awaiting_confirmation: '待确认记忆',
    completed: '回复已结束',
  };
  return (
    <View style={styles.group}>
      <AgentWalletActionCards
        actions={walletActions}
        disabled={disabled}
        appearance={appearance}
        onOpen={chat.work.openWallet}
        onInspect={chat.work.inspectWalletAction}
        onCancel={(id) => {
          const action = walletActions.find((a) => a.id === id);
          if (action) chat.work.cancelWalletAction(action.taskId, id);
        }}
        onResume={(id) => {
          const action = walletActions.find((a) => a.id === id);
          if (action) chat.work.resumeWalletAction(action.taskId, id);
        }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={styles.heading}
      >
        <Text style={styles.title}>工作与记忆</Text>
        <Text style={styles.muted}>
          {tasks.length} 项工作 · {memories.length} 条记忆 {open ? '⌃' : '⌄'}
        </Text>
      </Pressable>
      {open && (
        <>
          <Text style={styles.muted}>
            保存在本机。使用记忆时，内容会交给你选择的模型。资金执行暂未开放。
          </Text>
          {!data && (
            <>
              <Text style={styles.muted}>本机资料尚未读取</Text>
              <Button
                appearance={appearance}
                label="重新读取"
                secondary
                disabled={disabled}
                onPress={chat.work.reload}
              />
            </>
          )}
          {tasks
            .slice()
            .reverse()
            .slice(selected * 10, (selected + 1) * 10)
            .map((task) => (
              <View key={task.id} style={styles.card}>
                <Text style={styles.muted}>{labels[task.status]}</Text>
                <PagedText text={task.prompt} appearance={appearance} style={styles.body} />
                {task.notes.map((note) => (
                  <View key={note.id} style={styles.group}>
                    <Text style={styles.title}>{note.title}</Text>
                    <PagedText text={note.content} appearance={appearance} style={styles.body} />
                  </View>
                ))}
                {task.proposal && (
                  <View style={styles.group}>
                    <Text style={styles.title}>保存这条记忆？</Text>
                    <Text style={styles.body}>{task.proposal.title}</Text>
                    <PagedText
                      text={task.proposal.content}
                      appearance={appearance}
                      style={styles.body}
                    />
                    <View style={styles.row}>
                      <Button
                        appearance={appearance}
                        label="保存记忆"
                        disabled={disabled}
                        onPress={() => chat.work.decide(task.id, true)}
                      />
                      <Button
                        appearance={appearance}
                        label="不保存"
                        secondary
                        disabled={disabled}
                        onPress={() => chat.work.decide(task.id, false)}
                      />
                    </View>
                  </View>
                )}
                <WorkSources sources={task.sources} appearance={appearance} />
                <View style={styles.row}>
                  {task.status !== 'completed' && task.status !== 'awaiting_confirmation' && (
                    <Button
                      appearance={appearance}
                      label="继续任务"
                      disabled={disabled}
                      onPress={() => chat.work.resume(task.id)}
                    />
                  )}
                  <Button
                    appearance={appearance}
                    label="删除工作"
                    secondary
                    disabled={disabled}
                    onPress={() =>
                      Alert.alert('删除这项工作？', '工作成果和进度将从本机删除。', [
                        { text: '取消', style: 'cancel' },
                        {
                          text: '删除',
                          style: 'destructive',
                          onPress: () => chat.work.deleteTask(task.id),
                        },
                      ])
                    }
                  />
                </View>
              </View>
            ))}
          {pages > 1 && (
            <View style={styles.row}>
              <Button
                appearance={appearance}
                label="上一页"
                disabled={selected === 0}
                secondary
                onPress={() => setPage(selected - 1)}
              />
              <Text style={styles.muted}>
                {selected + 1} / {pages}
              </Text>
              <Button
                appearance={appearance}
                label="下一页"
                disabled={selected === pages - 1}
                secondary
                onPress={() => setPage(selected + 1)}
              />
            </View>
          )}
          {memories.map((memory) => (
            <View style={styles.card} key={memory.id}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: memoryId === memory.id }}
                style={styles.heading}
                onPress={() => setMemoryId(memoryId === memory.id ? null : memory.id)}
              >
                <Text style={styles.title}>{memory.title}</Text>
              </Pressable>
              {memoryId === memory.id && (
                <>
                  <PagedText text={memory.content} appearance={appearance} style={styles.body} />
                  <Button
                    appearance={appearance}
                    label="删除记忆"
                    secondary
                    disabled={disabled}
                    onPress={() =>
                      Alert.alert('删除这条记忆？', '本机工作历史中的原始内容需单独删除。', [
                        { text: '取消', style: 'cancel' },
                        {
                          text: '删除',
                          style: 'destructive',
                          onPress: () => chat.work.deleteMemory(memory.id),
                        },
                      ])
                    }
                  />
                </>
              )}
            </View>
          ))}
          {data && !tasks.length && !memories.length && (
            <Text style={styles.muted}>还没有保存的工作或记忆</Text>
          )}
        </>
      )}
    </View>
  );
}
const createStyles = (c: typeof agentColors | typeof studioColors) =>
  StyleSheet.create({
    group: { gap: 10 },
    heading: {
      minHeight: 44,
      gap: 8,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
    },
    title: { fontSize: 16, fontWeight: '600', color: c.text },
    muted: { fontSize: 12, lineHeight: 18, color: c.secondaryText },
    body: { fontSize: 15, lineHeight: 23, color: c.text },
    card: {
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      padding: 14,
      gap: 12,
    },
    row: { gap: 10, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
    source: { color: c.accent, fontSize: 14, textDecorationLine: 'underline' },
    link: { gap: 4, minHeight: 44, paddingVertical: 8 },
  });
