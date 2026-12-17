/* A local-first assistant for the Superfast wallet. */
/* eslint-disable @metamask/design-tokens/color-no-hex, react-native/no-color-literals */
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import Svg, { Path } from 'react-native-svg';
import {
  NavigationProp,
  ParamListBase,
  useNavigation,
} from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { selectSelectedInternalAccount } from '../../../selectors/accountsController';
import { selectProviderConfig } from '../../../selectors/networkController';
import { useTheme } from '../../../util/theme';
import { AppThemeKey } from '../../../util/theme/models';
import {
  toEthereumAddress,
  toSuperfastAddress,
} from '../../../util/superfast/address';
import Routes from '../../../constants/navigation/Routes';
import styles from './styles';

interface Message {
  id: number;
  role: 'assistant' | 'user';
  text: string;
}

function AgentIcon({
  name,
  color,
  size,
}: {
  name: 'back' | 'receive' | 'send';
  color: string;
  size: number;
}) {
  const path =
    name === 'back' ? (
      <Path d="m15 5-7 7 7 7" />
    ) : name === 'receive' ? (
      <>
        <Path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3" />
      </>
    ) : (
      <Path d="M5 19 19 5M8 5h11v11" />
    );
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {path}
    </Svg>
  );
}

const suggestions = [
  '我的地址',
  '当前网络',
  '打开网络管理',
  '打开质押',
  '打开交易记录',
  '收款地址',
];

const normalizeInput = (value: string) => value.trim().toLowerCase();

export default function SuperfastAgent() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const insets = useSafeAreaInsets();
  const account = useSelector(selectSelectedInternalAccount);
  const provider = useSelector(selectProviderConfig);
  const { themeAppearance } = useTheme();
  const dark = themeAppearance === AppThemeKey.dark;
  const [input, setInput] = useState('');
  const [messageId, setMessageId] = useState(2);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      role: 'assistant',
      text: '你好，我是 superfast 钱包助手。你可以查询地址和网络状态，也可以让我打开质押、交易记录或网络管理。',
    },
  ]);

  const colors = dark
    ? {
        background: '#0B1017',
        surface: '#141C27',
        elevated: '#1D2A38',
        border: '#293544',
        text: '#F4F7F2',
        muted: '#9CA9B8',
        accent: '#C7F36B',
        info: '#8DD8FF',
      }
    : {
        background: '#F4F7F2',
        surface: '#FFFFFF',
        elevated: '#EDF3EA',
        border: '#DCE6DC',
        text: '#0B1017',
        muted: '#52606D',
        accent: '#6E941C',
        info: '#14749D',
      };

  const address = account?.address ?? '';
  const addressSummary = useMemo(() => {
    if (!address) return '当前没有选择账户。';
    try {
      const superfast = toSuperfastAddress(address);
      return `superfast 地址\n${superfast}\n\nEthereum 地址\n${toEthereumAddress(address)}`;
    } catch {
      return '当前账户暂不支持 superfast 地址转换。';
    }
  }, [address]);

  const sendMessage = useCallback(
    (value: string) => {
      const text = value.trim();
      if (!text) return;
      const nextId = messageId + 1;
      const command = normalizeInput(text);
      let response =
        '我可以帮你查询地址、网络状态，或打开质押、交易记录和网络管理。';

      if (command.includes('地址') || command.includes('address')) {
        response = addressSummary;
      } else if (
        command.includes('网络管理') ||
        command.includes('切换网络') ||
        command.includes('manage network')
      ) {
        navigation.navigate(Routes.SETTINGS_VIEW, {
          screen: Routes.SETTINGS.NETWORKS_MANAGEMENT,
        });
        response = '已打开网络管理。请确认 RPC、REST 和 CometBFT 节点配置。';
      } else if (
        command.includes('网络') ||
        command.includes('节点') ||
        command.includes('network')
      ) {
        response =
          provider.ticker === 'SFAST' && provider.rpcUrl
            ? `当前网络已选择\n链 ID：${provider.chainId || '未知'}\n节点：已配置 RPC，可在网络状态中继续核验。`
            : '当前还没有配置并选择 superfast 网络。';
      } else if (command.includes('质押') || command.includes('staking')) {
        navigation.navigate('SuperfastValidators');
        response = '已打开验证者与质押入口。';
      } else if (command.includes('交易') || command.includes('记录')) {
        navigation.navigate(Routes.TRANSACTIONS_VIEW, {
          screen: Routes.TRANSACTIONS_VIEW,
        });
        response = '已打开交易记录。';
      } else if (command.includes('收款') || command.includes('receive')) {
        response = addressSummary;
      } else if (command.includes('转账') || command.includes('发送')) {
        navigation.navigate(Routes.SEND.DEFAULT, {
          screen: Routes.SEND.RECIPIENT,
          params: { txMeta: { action: 'send-eth' } },
        });
        response = '已打开转账流程。请在确认页核对收款人、金额和网络。';
      }

      setMessages((current) => [
        ...current,
        { id: nextId - 1, role: 'user', text },
        { id: nextId, role: 'assistant', text: response },
      ]);
      setMessageId(nextId + 1);
      setInput('');
    },
    [
      addressSummary,
      messageId,
      navigation,
      provider.chainId,
      provider.rpcUrl,
      provider.ticker,
    ],
  );

  const copyAddress = useCallback(() => {
    if (!address) {
      Alert.alert('无法复制地址', '请先选择一个钱包账户。');
      return;
    }
    try {
      Clipboard.setString(toSuperfastAddress(address));
      Alert.alert('已复制', 'superfast 地址已复制到剪贴板。');
    } catch {
      Alert.alert('无法复制地址', '当前账户暂不支持 superfast 地址转换。');
    }
  }, [address]);

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="返回"
          onPress={() => navigation.goBack()}
          style={styles.headerButton}
        >
          <AgentIcon name="back" color={colors.text} size={22} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>钱包 Agent</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="复制收款地址"
          onPress={copyAddress}
          style={styles.headerButton}
        >
          <AgentIcon name="receive" color={colors.text} size={21} />
        </Pressable>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View
          style={[
            styles.intro,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.eyebrow, { color: colors.info }]}>
            SUPERFAST WALLET
          </Text>
          <Text style={[styles.introTitle, { color: colors.text }]}>
            钱包助手
          </Text>
          <Text style={[styles.introBody, { color: colors.muted }]}>
            本地优先的操作入口，帮助你快速找到钱包信息和常用页面。
          </Text>
          <View style={[styles.privacy, { backgroundColor: colors.elevated }]}>
            <Text style={[styles.privacyText, { color: colors.accent }]}>
              当前会话数据只在本机处理
            </Text>
          </View>
        </View>
        <View style={styles.messages}>
          {messages.map((message) => (
            <View
              key={message.id}
              style={[
                styles.message,
                message.role === 'user'
                  ? styles.messageUser
                  : styles.messageAssistant,
                {
                  backgroundColor:
                    message.role === 'user' ? colors.accent : colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.messageText,
                  message.role === 'user'
                    ? styles.messageTextUser
                    : [styles.messageTextAssistant, { color: colors.text }],
                ]}
              >
                {message.text}
              </Text>
              {message.role === 'assistant' && (
                <Text style={[styles.messageMeta, { color: colors.muted }]}>
                  钱包助手
                </Text>
              )}
            </View>
          ))}
        </View>
        <View style={styles.suggestions}>
          {suggestions.map((suggestion) => (
            <Pressable
              key={suggestion}
              accessibilityRole="button"
              onPress={() => sendMessage(suggestion)}
              style={[
                styles.suggestion,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.suggestionText, { color: colors.text }]}>
                {suggestion}
              </Text>
            </Pressable>
          ))}
        </View>
        <View
          style={[
            styles.composer,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <TextInput
            accessibilityLabel="输入钱包助手问题"
            value={input}
            onChangeText={setInput}
            onSubmitEditing={() => sendMessage(input)}
            placeholder="问问钱包助手"
            placeholderTextColor={colors.muted}
            returnKeyType="send"
            style={[styles.input, { color: colors.text }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="发送问题"
            onPress={() => sendMessage(input)}
            style={[styles.send, { backgroundColor: colors.accent }]}
          >
            <AgentIcon name="send" color="#0B1017" size={19} />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
