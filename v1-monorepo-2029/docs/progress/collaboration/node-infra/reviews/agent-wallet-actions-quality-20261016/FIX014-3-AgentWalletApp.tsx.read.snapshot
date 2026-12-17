import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
  type ViewStyle,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AiChatPanel, type AiChatView } from './AiChatPanel';
import { ConnectionPanel } from './ConnectionPanel';
import { ProxySettings } from './ProxySettings';
import { WalletIcon as Icon } from './WalletIcon';
import { VoiceHold } from './VoiceHold';
import { VoiceSettings } from './VoiceSettings';
import { AgentWorkPanel, WorkSources } from './AgentWorkPanel';
import { agentColors } from './agentTheme';
import { PagedText } from './PagedText';
import { CustodyObservationScreen } from './CustodyObservationScreen';

const { text: ink, secondaryText: muted, accent: green, background } = agentColors;
type Tab = 'agent' | 'wallet' | 'records';
type Artwork = { logo: ImageSourcePropType; orbit: ImageSourcePropType };

function Control({
  children,
  onPress,
  label,
  style,
  disabled = false,
  selected = false,
}: {
  children: React.ReactNode;
  onPress: () => void;
  label: string;
  style?: ViewStyle;
  disabled?: boolean;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.control,
        style,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function AgentWalletApp({ logo, orbit }: Artwork) {
  const [tab, setTab] = useState<Tab>('agent');
  const [proxyOpen, setProxyOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [observationOpen, setObservationOpen] = useState(false);
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <AiChatPanel
        onWalletNavigate={setTab}
        active={tab === 'agent' && !proxyOpen && !voiceOpen && !observationOpen}
        render={(chat) =>
          observationOpen ? (
            <CustodyObservationScreen onClose={() => setObservationOpen(false)} />
          ) : voiceOpen ? (
            <VoiceSettings onClose={() => setVoiceOpen(false)} />
          ) : proxyOpen ? (
            <ProxySettings onClose={() => setProxyOpen(false)} />
          ) : (
            <AgentSurface
              chat={chat}
              tab={tab}
              setTab={setTab}
              logo={logo}
              orbit={orbit}
              onOpenProxy={() => setProxyOpen(true)}
              onOpenVoice={() => setVoiceOpen(true)}
              onOpenObservation={() => setObservationOpen(true)}
            />
          )
        }
      />
    </SafeAreaProvider>
  );
}

function AgentSurface({
  chat,
  tab,
  setTab,
  logo,
  orbit,
  onOpenProxy,
  onOpenVoice,
  onOpenObservation,
}: Artwork & {
  chat: AiChatView;
  tab: Tab;
  setTab: (tab: Tab) => void;
  onOpenProxy: () => void;
  onOpenVoice: () => void;
  onOpenObservation: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [keyboard, setKeyboard] = useState(Keyboard.isVisible);
  const [nodeOpen, setNodeOpen] = useState(false);
  const [voice, setVoice] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const heroSize = keyboard
    ? Math.min(width - 20, height * 0.25, 180)
    : Math.min(width - 20, height * 0.46, 430);
  const input = useRef<TextInput>(null);
  const conversation = chat.messages.length > 0;
  function send() {
    if (!chat.text.trim()) {
      setVoice(false);
      requestAnimationFrame(() => input.current?.focus());
      return;
    }
    if (!chat.configured) {
      chat.openSettings();
      return;
    }
    if (!chat.modelListReady) {
      chat.refreshModels();
      return;
    }
    chat.send();
  }
  function changeTab(next: Tab) {
    Keyboard.dismiss();
    setTab(next);
  }
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior="padding"
        enabled={Platform.OS !== 'android' || keyboard}
      >
        <View style={styles.header}>
          <View style={styles.brand}>
            <Image source={logo} style={styles.logo} />
            <Text style={styles.wordmark}>superfast</Text>
          </View>
          <View style={styles.headerActions}>
            {tab === 'agent' && (
              <Control
                label="AI 设置"
                onPress={chat.openSettings}
                disabled={!chat.foreground || chat.busy}
                style={styles.historyButton}
              >
                <Icon name="settings" size={22} />
              </Control>
            )}
            <Control label="打开钱包" onPress={() => changeTab('wallet')} style={styles.walletPill}>
              <Icon name="wallet" />
              <Text style={styles.walletLabel}>钱包</Text>
            </Control>
            <Control
              label="打开记录"
              onPress={() => changeTab('records')}
              style={styles.historyButton}
            >
              <Icon name="clock" />
            </Control>
          </View>
        </View>
        {tab === 'agent' ? (
          <>
            <ScrollView
              style={styles.fill}
              contentContainerStyle={styles.homeContent}
              keyboardShouldPersistTaps="handled"
            >
              <AgentWorkPanel chat={chat} />
              {!conversation && (
                <>
                  <Text style={styles.eyebrow}>YOUR PERSONAL AGENT</Text>
                  <View style={{ height: heroSize * 0.8, overflow: 'hidden' }}>
                    <Image
                      source={orbit}
                      resizeMode="contain"
                      accessible={false}
                      style={{
                        width: heroSize,
                        height: heroSize,
                        alignSelf: 'center',
                        marginTop: -heroSize * 0.08,
                      }}
                    />
                  </View>
                  <Text style={styles.greeting}>我在。随时开聊。</Text>
                  <Text style={styles.subtitle}>从一个想法，开始下一步。</Text>
                  <View style={styles.quickActions}>
                    <Control
                      label="看看我的资产"
                      onPress={() => changeTab('wallet')}
                      style={styles.quick}
                    >
                      <Icon name="chart" />
                      <Text style={styles.quickText}>看看我的资产</Text>
                      <Icon name="upRight" color={muted} size={16} />
                    </Control>
                    <Control
                      label="准备一笔转账"
                      onPress={() => chat.setText('帮我准备一笔转账')}
                      style={styles.quick}
                    >
                      <Icon name="plane" />
                      <Text style={styles.quickText}>准备一笔转账</Text>
                      <Icon name="upRight" color={muted} size={16} />
                    </Control>
                  </View>
                  <Control
                    label="查看 Agent 当前能力"
                    onPress={() =>
                      Alert.alert(
                        '我可以帮你',
                        '可检查钱包服务、整理转账意图，并在任务卡查看缺项、取消或重新检查；可打开钱包和记录。记忆保存由你确认。资金执行仍待可信账户与逐笔签名服务接通。',
                      )
                    }
                    style={styles.more}
                  >
                    <Text style={styles.moreText}>还有什么可以做？</Text>
                    <Icon name="right" color="#C1C8BE" size={18} />
                  </Control>
                </>
              )}
              {chat.messages.map((message, index) => (
                <View
                  key={index}
                  style={[styles.message, message.role === 'user' && styles.userMessage]}
                >
                  <Text style={styles.messageRole}>
                    {message.role === 'user' ? '你' : 'superfast · AI'}
                  </Text>
                  <PagedText text={message.content} style={styles.messageText} appearance="agent" />
                </View>
              ))}
              {(chat.busy || chat.status.error || conversation) && (
                <View style={styles.status} accessibilityLiveRegion="polite">
                  <Text style={styles.statusText}>{chat.status.message}</Text>
                  {chat.busy && <ActivityIndicator color={green} />}
                </View>
              )}
              <WorkSources
                sources={
                  chat.work.data?.tasks.find((task) => task.id === chat.work.activeId)?.sources ??
                  []
                }
              />
            </ScrollView>
            <View style={styles.composer}>
              <View style={styles.inputRow}>
                <Control
                  label={voice ? '切换文字输入' : '切换按住说话'}
                  onPress={() => {
                    Keyboard.dismiss();
                    setVoice(!voice);
                  }}
                  disabled={!chat.foreground || chat.busy}
                  style={styles.voiceToggle}
                >
                  <Icon
                    name={voice ? 'keyboard' : 'microphone'}
                    color={voice ? green : muted}
                    size={23}
                  />
                </Control>
                {voice ? (
                  <VoiceHold
                    onSettings={onOpenVoice}
                    active={chat.foreground && !chat.busy && tab === 'agent'}
                    onResult={(text) => {
                      const draft = chat.text ? `${chat.text}\n${text}` : text;
                      chat.setText(draft);
                      setVoice(false);
                    }}
                  />
                ) : (
                  <TextInput
                    ref={input}
                    testID="agent-message-input"
                    accessibilityLabel="说说你的想法"
                    placeholder="说说你的想法…"
                    placeholderTextColor={muted}
                    value={chat.text}
                    onChangeText={chat.setText}
                    multiline
                    editable={chat.foreground && !chat.busy}
                    style={styles.input}
                    selectionColor={green}
                  />
                )}
                {!voice && (!!chat.text.trim() || chat.busy) && (
                  <Control
                    label={chat.busy ? '取消请求' : '发送消息'}
                    onPress={chat.busy ? chat.cancel : send}
                    disabled={!chat.foreground || (!chat.busy && !chat.text.trim())}
                    style={styles.sendRing}
                  >
                    <View style={styles.sendCore}>
                      {chat.busy ? (
                        <View style={styles.stop} />
                      ) : (
                        <Icon name="arrow" color={background} size={23} />
                      )}
                    </View>
                  </Control>
                )}
              </View>
            </View>
          </>
        ) : (
          <ScrollView
            style={styles.fill}
            contentContainerStyle={styles.secondaryPage}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.pageTitle}>{tab === 'wallet' ? '我的钱包' : '记录'}</Text>
            {tab === 'wallet' ? (
              <>
                <View style={styles.assetCard}>
                  <Text style={styles.assetLabel}>总资产</Text>
                  <Text style={styles.amount}>—</Text>
                  <Text style={styles.assetLabel}>尚未创建或导入钱包</Text>
                  <View style={styles.balanceRow}>
                    <Text style={styles.assetLabel}>可用 —</Text>
                    <Text style={styles.assetLabel}>质押 —</Text>
                  </View>
                </View>
                <Text style={styles.note}>创建与导入暂未开放。</Text>
                <Control
                  label="本地钱包状态"
                  onPress={onOpenObservation}
                  style={styles.settingsButton}
                >
                  <Icon name="wallet" />
                  <Text style={styles.quickText}>本地钱包状态</Text>
                  <Icon name="upRight" color={muted} size={16} />
                </Control>
                <Control label="语音服务设置" onPress={onOpenVoice} style={styles.settingsButton}>
                  <Icon name="microphone" />
                  <Text style={styles.quickText}>语音服务</Text>
                  <Icon name="upRight" color={muted} size={16} />
                </Control>
                <Control label="网络代理设置" onPress={onOpenProxy} style={styles.settingsButton}>
                  <Icon name="network" />
                  <Text style={styles.quickText}>网络代理 · Clash HTTP</Text>
                  <Icon name="upRight" color={muted} size={16} />
                </Control>
                <Control
                  label="节点连接设置"
                  onPress={() => setNodeOpen(true)}
                  style={styles.settingsButton}
                >
                  <Icon name="node" />
                  <Text style={styles.quickText}>节点连接设置</Text>
                  <Icon name="upRight" color={muted} size={16} />
                </Control>
                <Control
                  label="回到 Agent"
                  onPress={() => changeTab('agent')}
                  style={styles.settingsButton}
                >
                  <Icon name="chat" />
                  <Text style={styles.quickText}>和 Agent 继续聊</Text>
                </Control>
              </>
            ) : (
              <View style={styles.empty}>
                <Icon name="record" color={muted} size={28} />
                <Text style={styles.emptyTitle}>暂无已确认交易记录</Text>
                <Text style={styles.note}>交易确认后显示在这里。</Text>
              </View>
            )}
          </ScrollView>
        )}
        {!keyboard && (
          <View style={[styles.navigation, { paddingBottom: Math.max(insets.bottom, 6) }]}>
            {(
              [
                ['agent', 'Agent', 'chat'],
                ['wallet', '钱包', 'wallet'],
                ['records', '记录', 'record'],
              ] as const
            ).map(([id, label, icon]) => (
              <Control
                key={id}
                label={label}
                selected={tab === id}
                onPress={() => changeTab(id)}
                style={styles.tab}
              >
                <Icon name={icon} color={tab === id ? green : muted} size={25} />
                <Text style={[styles.tabText, tab === id && styles.selectedText]}>{label}</Text>
                <View style={[styles.dot, { opacity: tab === id ? 1 : 0 }]} />
              </Control>
            ))}
          </View>
        )}
      </KeyboardAvoidingView>
      <Modal visible={nodeOpen} animationType="slide" onRequestClose={() => setNodeOpen(false)}>
        <SafeAreaView style={styles.nodeScreen}>
          <ScrollView contentContainerStyle={styles.secondaryPage}>
            <Control label="关闭节点设置" onPress={() => setNodeOpen(false)}>
              <Text style={styles.quickText}>返回钱包</Text>
            </Control>
            <ConnectionPanel active={nodeOpen} appearance="agent" />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: background },
  header: {
    minHeight: 62,
    paddingHorizontal: 18,
    paddingTop: 5,
    paddingBottom: 9,
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  logo: { width: 34, height: 34 },
  wordmark: { color: ink, fontSize: 21, fontWeight: '800', letterSpacing: -1.2 },
  headerActions: { flexDirection: 'row', gap: 8 },
  control: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  walletPill: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 11,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#303630',
    backgroundColor: '#101510',
  },
  walletLabel: { color: ink, fontSize: 15 },
  historyButton: {
    width: 44,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#303630',
    backgroundColor: '#101510',
  },
  homeContent: { flexGrow: 1, paddingHorizontal: 18, paddingBottom: 6, justifyContent: 'center' },
  eyebrow: {
    color: '#858B85',
    fontSize: 10,
    letterSpacing: 3,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 6,
  },
  greeting: {
    color: ink,
    fontWeight: '700',
    fontSize: 29,
    lineHeight: 42,
    textAlign: 'center',
    marginTop: 2,
  },
  subtitle: { color: muted, fontSize: 16, lineHeight: 26, textAlign: 'center', marginTop: 1 },
  quickActions: { flexDirection: 'row', gap: 10, marginTop: 19 },
  quick: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 10,
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#343C34',
    borderRadius: 14,
    backgroundColor: '#0C110D',
  },
  quickText: { color: '#C4C9C3', fontSize: 13, flexShrink: 1 },
  diagonal: { color: '#BEC5BD', fontSize: 18 },
  more: {
    alignSelf: 'center',
    marginTop: 8,
    marginBottom: 12,
    flexDirection: 'row',
    gap: 7,
    borderBottomColor: green,
    borderBottomWidth: 1,
  },
  moreText: {
    color: '#C1C8BE',
    fontSize: 13,
    paddingBottom: 5,
  },
  composer: {
    flexShrink: 0,
    marginHorizontal: 17,
    marginTop: 8,
    marginBottom: 12,
    minHeight: 58,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#646D62',
    backgroundColor: '#0E140F',
  },
  input: {
    flex: 1,
    color: ink,
    minHeight: 44,
    maxHeight: 112,
    fontSize: 17,
    paddingVertical: 7,
    textAlignVertical: 'top',
  },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  voiceToggle: { width: 44, height: 46, flexShrink: 0 },
  sendRing: {
    height: 44,
    minHeight: 44,
    width: 44,
    flexShrink: 0,
  },
  sendCore: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stop: { width: 14, height: 14, backgroundColor: background, borderRadius: 2 },
  navigation: {
    flexDirection: 'row',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#252C25',
    backgroundColor: background,
  },
  tab: { flex: 1, gap: 4, minHeight: 58 },
  tabText: { color: muted, fontSize: 13 },
  selectedText: { color: green },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: green },
  pressed: { opacity: 0.65, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.55 },
  message: {
    borderWidth: 1,
    borderColor: '#252F25',
    backgroundColor: '#0D140E',
    padding: 16,
    borderRadius: 18,
    marginVertical: 7,
  },
  userMessage: { backgroundColor: '#1B2713', marginLeft: 24 },
  messageRole: { color: '#B0BD9D', fontSize: 11, marginBottom: 8 },
  messageText: { color: ink, fontSize: 16, lineHeight: 26 },
  status: { flexDirection: 'row', gap: 8, paddingVertical: 12 },
  statusText: { color: muted, fontSize: 12, flex: 1 },
  secondaryPage: { padding: 22, gap: 22 },
  pageTitle: { color: ink, fontSize: 30, fontWeight: '700' },
  assetCard: {
    padding: 24,
    borderWidth: 1,
    borderColor: '#364333',
    borderRadius: 24,
    backgroundColor: '#101A10',
    gap: 14,
  },
  assetLabel: { color: '#ADB8A3', fontSize: 14 },
  amount: { color: ink, fontSize: 48 },
  balanceRow: { flexDirection: 'row', gap: 30 },
  note: { color: muted, fontSize: 14, lineHeight: 23 },
  settingsButton: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: '#343C34',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 14,
    paddingHorizontal: 16,
  },
  empty: { alignItems: 'center', paddingVertical: 70, gap: 16 },
  emptyTitle: { color: ink, fontSize: 18 },
  nodeScreen: { flex: 1, backgroundColor: background },
});
