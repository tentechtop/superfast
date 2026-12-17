import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, TextInput, View } from 'react-native';
import { RuntimeConnection } from '@superfast/node-client';
import { Button } from './Button';
import { colors as studioColors } from './theme';
import { agentColors, type WalletAppearance } from './agentTheme';

type Connection = ReturnType<RuntimeConnection['getState']>;

export function ConnectionPanel({
  title = '连接节点',
  active = true,
  appearance = 'studio',
}: {
  title?: string;
  active?: boolean;
  appearance?: WalletAppearance;
}) {
  const colors = appearance === 'agent' ? agentColors : studioColors;
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [help, setHelp] = useState(false);
  const [endpoint, setEndpoint] = useState('');
  const [connection, setConnection] = useState<Connection>({ kind: 'idle' });
  const [appState, setAppState] = useState(AppState.currentState);
  const session = useRef<RuntimeConnection | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    // Each effect setup owns its session, including StrictMode effect replay.
    const current = new RuntimeConnection();
    session.current = current;
    current.setActive(activeRef.current && AppState.currentState === 'active');
    const unsubscribe = current.subscribe(() => setConnection(current.getState()));
    setConnection(current.getState());
    setAppState(AppState.currentState);
    const listener = AppState.isAvailable
      ? AppState.addEventListener('change', (nextState) => {
          current.setActive(activeRef.current && nextState === 'active');
          setAppState(nextState);
        })
      : null;
    return () => {
      listener?.remove();
      unsubscribe();
      if (session.current === current) session.current = null;
      current.dispose();
    };
  }, []);

  const foreground = active && appState === 'active';
  useEffect(() => {
    session.current?.setActive(foreground);
  }, [foreground]);

  const connecting = connection.kind === 'connecting';
  const snapshot = connection.kind === 'snapshot' || connection.kind === 'stale';
  return (
    <View style={styles.panel}>
      <Text style={styles.title}>{title}</Text>
      <TextInput
        accessibilityLabel="节点服务地址"
        placeholder="节点地址"
        placeholderTextColor={colors.secondaryText}
        value={endpoint}
        onChangeText={(value) => {
          session.current?.clear();
          setEndpoint(value);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        style={styles.input}
        selectionColor={colors.accent}
      />
      <View style={styles.actions}>
        <Button
          appearance={appearance}
          label={connecting ? '查询中…' : '连接 / 刷新'}
          onPress={() => {
            if (active && AppState.currentState === 'active')
              void session.current?.connect(endpoint);
          }}
          disabled={!endpoint.trim() || connecting || !foreground}
        />
        {connection.kind !== 'idle' && (
          <Button
            appearance={appearance}
            label={connecting ? '取消' : '清除快照'}
            onPress={() => session.current?.clear()}
            secondary
          />
        )}
      </View>
      <Button
        appearance={appearance}
        label={help ? '收起连接帮助' : '连接帮助'}
        secondary
        onPress={() => setHelp(!help)}
      />
      {help && (
        <Text style={styles.description}>
          填写节点服务地址，连接后核对实际运行状态。当前接口仅查询进程状态，尚不提供交易服务。
        </Text>
      )}
      <View
        accessibilityLiveRegion="polite"
        accessibilityState={{ busy: connecting }}
        style={styles.result}
      >
        {connection.kind === 'idle' && <Text style={styles.description}>尚未连接节点</Text>}
        {connecting && (
          <>
            <ActivityIndicator accessibilityLabel="正在查询节点运行状态" color={colors.action} />
            <Text style={styles.description}>正在查询节点运行状态…</Text>
          </>
        )}
        {connection.kind === 'error' && <Text style={styles.error}>{connection.message}</Text>}
        {snapshot && (
          <>
            <Text style={styles.connected}>
              {connection.kind === 'stale'
                ? '运行快照已过期 · 需重新查询'
                : '运行状态快照 · 链尚未初始化'}
            </Text>
            {connection.kind === 'stale' && (
              <Text style={styles.description}>
                {connection.reason === 'inactive'
                  ? '离开前台或当前工作区后，历史快照不代表当前运行状态。'
                  : '查询结果已超过有效期，历史快照不代表当前运行状态。'}
              </Text>
            )}
            <Text selectable style={styles.description}>
              {connection.endpoint}
            </Text>
            <Text style={styles.description}>
              软件 {connection.status.softwareVersion} · {connection.status.process.os} /{' '}
              {connection.status.process.arch}
            </Text>
            <Text style={styles.description}>
              进程 {connection.status.process.pid} · 已运行 {connection.status.process.uptimeMs} ms
            </Text>
            <Text style={styles.description}>
              查询于 {new Date(connection.checkedAt).toLocaleString()} · 不具备交易服务
            </Text>
          </>
        )}
        {!foreground && <Text style={styles.description}>请在前台的当前工作区手动查询节点。</Text>}
      </View>
    </View>
  );
}
const createStyles = (colors: typeof agentColors) =>
  StyleSheet.create({
    panel: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.soft,
      padding: 22,
      gap: 14,
    },
    title: { fontSize: 20, fontWeight: '600', color: colors.text },
    description: { fontSize: 14, lineHeight: 22, color: colors.secondaryText },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      color: colors.text,
      backgroundColor: colors.background,
      padding: 14,
      minHeight: 48,
      borderRadius: 12,
      fontSize: 15,
    },
    actions: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
    result: { gap: 4, minHeight: 26 },
    connected: { color: colors.text, fontSize: 15, fontWeight: '500' },
    error: { color: '#A52323', fontSize: 14, lineHeight: 22 },
  });
