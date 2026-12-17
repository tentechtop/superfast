import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { PagedText } from './PagedText';
import { agentColors, type WalletAppearance } from './agentTheme';
import type { AgentWalletAction } from './agentWalletActions';
import { colors } from './theme';

type Props = {
  actions: readonly AgentWalletAction[];
  disabled: boolean;
  appearance?: WalletAppearance;
  onOpen: (target: 'wallet' | 'records') => void;
  onInspect: (id: string) => void;
  onCancel: (id: string) => void;
  onResume: (id: string) => void;
};

const labels: Record<AgentWalletAction['stage'], string> = {
  needs_input: '待补充',
  blocked: '暂不可执行',
  ready_to_open: '可打开',
  opened: '已打开',
  paused: '已暂停',
  cancelled: '已取消',
};

const explanations: Record<AgentWalletAction['stage'], string> = {
  needs_input: '补充缺项后，可重新检查。',
  blocked: '执行条件尚未满足。此处只保留意图，不会签名或提交。',
  ready_to_open: '只打开页面，不会签名或提交。',
  opened: '页面已打开，不代表资金操作已执行。',
  paused: '动作已暂停，可重新检查当前条件。',
  cancelled: '这项动作已取消。',
};

const missingLabels: Record<AgentWalletAction['missing'][number], string> = {
  recipient: '收款对象',
  amount: '金额',
  asset: '资产',
  wallet_identity: '本地钱包',
  trusted_network: '可信网络',
  trusted_account: '可信账户',
  asset_metadata: '资产信息',
  simulation: '交易模拟',
  native_signing: '逐笔签名',
  submission: '节点提交',
  final_receipt: '真实回执',
  ui_navigation: '页面入口',
};

// A page limits simultaneous rendering only; every supplied action remains reachable.
const pageSize = 6;

export function AgentWalletActionCards({ actions, ...props }: Props) {
  const [page, setPage] = useState(0);
  const appearance = props.appearance ?? 'agent';
  const palette = appearance === 'agent' ? agentColors : colors;
  if (actions.length === 0) return null;
  const pages = Math.ceil(actions.length / pageSize);
  const selected = Math.min(page, pages - 1);
  return (
    <View style={styles.group}>
      <Text style={[styles.heading, { color: palette.text }]}>钱包动作 · {actions.length}</Text>
      {actions.slice(selected * pageSize, (selected + 1) * pageSize).map((action) => (
        <ActionCard key={action.id} action={action} {...props} appearance={appearance} />
      ))}
      {pages > 1 && (
        <View style={styles.row}>
          <Button
            appearance={appearance}
            secondary
            label="上一页"
            disabled={selected === 0}
            onPress={() => setPage(selected - 1)}
          />
          <Text style={[styles.muted, { color: palette.secondaryText }]}>
            第 {selected + 1} / {pages} 页
          </Text>
          <Button
            appearance={appearance}
            secondary
            label="下一页"
            disabled={selected === pages - 1}
            onPress={() => setPage(selected + 1)}
          />
        </View>
      )}
    </View>
  );
}

function ActionCard({
  action,
  appearance,
  disabled,
  onOpen,
  onInspect,
  onCancel,
  onResume,
}: Omit<Props, 'actions' | 'appearance'> & {
  action: AgentWalletAction;
  appearance: WalletAppearance;
}) {
  const [expanded, setExpanded] = useState(false);
  const palette = appearance === 'agent' ? agentColors : colors;
  const body = [styles.body, { color: palette.text }];
  const muted = [styles.muted, { color: palette.secondaryText }];
  const canOpen =
    action.uiTarget !== null && (action.stage === 'ready_to_open' || action.stage === 'opened');
  const canRecheck =
    action.stage === 'needs_input' || action.stage === 'blocked' || action.stage === 'paused';
  const canCancel = action.stage !== 'cancelled' && action.stage !== 'opened';
  return (
    <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Text style={muted}>{labels[action.stage]}</Text>
      <PagedText
        text={action.title}
        appearance={appearance}
        style={[styles.heading, { color: palette.text }]}
      />
      {action.missing.length > 0 && (
        <PagedText
          text={`待补齐：${action.missing.map((item) => missingLabels[item]).join('、')}`}
          appearance={appearance}
          style={muted}
        />
      )}
      {expanded && (
        <View style={styles.group}>
          <Text style={muted}>{explanations[action.stage]}</Text>
          {action.intent !== null && (
            <>
              <Text style={muted}>原始意图</Text>
              <PagedText
                appearance={appearance}
                style={body}
                text={`收款对象：${action.intent.recipient ?? '未提供'}\n金额：${action.intent.amount ?? '未提供'}\n资产：${action.intent.asset ?? '未提供'}`}
              />
            </>
          )}
        </View>
      )}
      <View style={styles.row}>
        <Button
          appearance={appearance}
          secondary
          label={expanded ? '收起详情' : '查看详情'}
          disabled={disabled}
          onPress={() => {
            if (!expanded) onInspect(action.id);
            setExpanded(!expanded);
          }}
        />
        {canOpen && (
          <Button
            appearance={appearance}
            label={action.uiTarget === 'wallet' ? '打开钱包' : '打开记录'}
            disabled={disabled}
            onPress={() => {
              if (action.uiTarget !== null) onOpen(action.uiTarget);
            }}
          />
        )}
        {canRecheck && (
          <Button
            appearance={appearance}
            secondary
            label="重新检查"
            disabled={disabled}
            onPress={() => onResume(action.id)}
          />
        )}
        {canCancel && (
          <Button
            appearance={appearance}
            secondary
            label="取消"
            disabled={disabled}
            onPress={() => onCancel(action.id)}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  heading: { fontSize: 16, fontWeight: '600', lineHeight: 23 },
  muted: { fontSize: 12, lineHeight: 18 },
  body: { fontSize: 15, lineHeight: 23 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 12 },
  row: { gap: 10, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
});
