import { StyleSheet, Text, View } from 'react-native';
import { ConnectionPanel } from './ConnectionPanel';
import { AiChatPanel } from './AiChatPanel';
import { colors, assetColors, geometry } from './theme';

// No wallet account, AI or financial service is fabricated by the bootstrap screen.
export function WalletHome({ active = true }: { active?: boolean }) {
  return (
    <View style={styles.page}>
      <View style={styles.asset}>
        <Text style={styles.assetLabel}>我的资产</Text>
        <Text accessibilityLabel="资产金额未知" style={styles.amount}>
          —
        </Text>
        <Text style={styles.assetLabel}>尚未创建或导入钱包</Text>
        <View style={styles.balances}>
          <Text style={styles.assetLabel}>可用 —</Text>
          <Text style={styles.assetLabel}>质押 —</Text>
        </View>
      </View>
      <View style={styles.intro}>
        <Text style={styles.eyebrow}>你的私人链上助理</Text>
        <Text style={styles.title}>看懂交易，{'\n'}再决定下一步。</Text>
        <Text style={styles.description}>先连接你的节点。</Text>
      </View>
      <AiChatPanel active={active} />
      <ConnectionPanel active={active} />
    </View>
  );
}
const styles = StyleSheet.create({
  page: { gap: 24 },
  asset: {
    padding: 24,
    borderRadius: geometry.walletAssetRadius,
    backgroundColor: assetColors.fallback,
    gap: 10,
  },
  assetLabel: { color: assetColors.secondaryText, fontSize: 14 },
  amount: { color: assetColors.text, fontSize: 46, fontWeight: '500' },
  balances: { flexDirection: 'row', gap: 28, marginTop: 10 },
  intro: { paddingVertical: 4, gap: 12 },
  eyebrow: { color: colors.secondaryText, fontSize: 13 },
  title: { color: colors.text, fontSize: 29, lineHeight: 40, fontWeight: '500' },
  description: { color: colors.secondaryText, fontSize: 16, lineHeight: 24 },
  composer: {
    backgroundColor: colors.surface,
    padding: 20,
    borderRadius: geometry.walletInputRadius,
    gap: 12,
    borderColor: colors.soft,
    borderWidth: 1,
  },
  caption: { color: colors.secondaryText, fontSize: 12, lineHeight: 18 },
});
