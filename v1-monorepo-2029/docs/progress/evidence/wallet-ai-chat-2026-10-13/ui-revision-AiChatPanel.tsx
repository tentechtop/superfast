import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AiClientError,
  isTextModelCandidate,
  listAiModels,
  normalizeAiEndpoint,
  sendAiChat,
  type AiConfig,
  type ChatMessage,
} from './aiClient';
import {
  aiNativeTransport,
  allocateAiRequestId,
  clearAiConfig,
  readAiConfig,
  writeAiConfig,
} from './aiNative';
import { Button } from './Button';
import { colors, geometry } from './theme';

const efforts: AiConfig['effort'][] = [
  'default',
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
];
const effortLabels: Record<AiConfig['effort'], string> = {
  default: '默认',
  none: '不思考',
  minimal: '极少',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '很高',
  max: '最高',
};
type Operation = { id: number; epoch: number; kind: 'models' | 'chat' };
type Status = { message: string; error: boolean };

/** Provider/native exception bodies and secrets never become UI text. */
function errorLabel(error: unknown): string {
  if (!(error instanceof AiClientError)) return '操作未完成，请检查原生服务和配置。';
  const messages: Record<string, string> = {
    ENDPOINT: '服务地址无效，请使用 HTTPS 或本机回环 HTTP。',
    CONFIG: 'AI 设置无效，请检查地址、密钥和模型。',
    API_KEY: 'API 密钥格式无效。',
    MODEL: '请读取实际模型列表并选择模型。',
    MESSAGES: '消息超过限制，请缩短内容或清空对话。',
    SECRET: '检测到密钥或恢复信息，请勿通过聊天发送。',
    SECRET_INPUT: '检测到密钥或恢复信息，请勿通过聊天发送。',
    SECRET_RESPONSE: '服务回复包含秘密信息，已拒绝显示。',
    TIMEOUT: '请求超时，本次没有取得完整回复。',
    CANCELLED: '请求已取消，本次没有取得回复。',
    HTTP: '服务拒绝了请求，请检查模型、密钥和思考选项。',
    RESPONSE: '服务没有返回可接受的完整文本。',
    NETWORK: '无法连接 AI 服务，请检查地址和服务状态。',
    UNAVAILABLE: '当前平台的系统安全存储或原生 AI 服务不可用。',
    RESPONSE_LIMIT: '服务回复超过大小限制，本次未接受。',
    INCOMPLETE: '服务没有返回完整文本，本次未接受。',
    MODEL_MISMATCH: '服务返回的模型与选择不符，本次未接受。',
    STORAGE: '系统安全存储操作失败，设置未确认保存。',
  };
  const code = Object.getOwnPropertyDescriptor(error, 'code')?.value as unknown;
  const message =
    typeof code === 'string' && Object.hasOwn(messages, code)
      ? messages[code]!
      : 'AI 操作未完成，请检查配置或稍后重试。';
  const status = Object.getOwnPropertyDescriptor(error, 'status')?.value as unknown;
  return typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599
    ? `${message}（HTTP ${status}）`
    : message;
}

function Action({ id, ...props }: { id: string } & Parameters<typeof Button>[0]) {
  return (
    <View testID={id} collapsable={false}>
      <Button {...props} />
    </View>
  );
}

/** Shared native text chat. It has no account, signing or transaction tools. */
export function AiChatPanel({ active = true }: { active?: boolean }) {
  const [config, setConfig] = useState<AiConfig | null>(null);
  const configRef = useRef<AiConfig | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const modelsSource = useRef<{ endpoint: string; apiKey: string } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [endpoint, setEndpoint] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [effort, setEffort] = useState<AiConfig['effort']>('default');
  const [operation, setOperation] = useState<Operation | null>(null);
  const operationRef = useRef<Operation | null>(null);
  const epoch = useRef(0);
  const mounted = useRef(false);
  const visible = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const focusRef = useRef(true);
  const [foreground, setForeground] = useState(false);
  const [storageBusy, setStorageBusy] = useState(false);
  const [status, setStatus] = useState<Status>({ message: '正在读取本机 AI 设置…', error: false });

  function setConversation(next: ChatMessage[]) {
    messagesRef.current = next;
    setMessages(next);
  }
  function stopOperation() {
    epoch.current++;
    const pending = operationRef.current;
    operationRef.current = null;
    if (pending !== null) {
      try {
        aiNativeTransport.cancel(pending.id);
      } catch {
        /* Late results remain invalid. */
      }
    }
    if (mounted.current) setOperation(null);
  }
  function canUse() {
    return (
      visible.current && activeRef.current && focusRef.current && AppState.currentState === 'active'
    );
  }
  function isCurrent(token: number) {
    return mounted.current && canUse() && token === epoch.current;
  }
  function applyConfig(value: AiConfig | null) {
    configRef.current = value;
    setConfig(value);
    setEndpoint(value?.endpoint ?? '');
    setApiKey(value?.apiKey ?? '');
    setModel(value?.model ?? '');
    setEffort(value?.effort ?? 'default');
  }
  async function reloadConfig() {
    stopOperation();
    const token = epoch.current;
    setStorageBusy(true);
    setStatus({ message: '正在读取系统安全存储…', error: false });
    try {
      const value = await readAiConfig();
      if (!isCurrent(token)) return;
      applyConfig(value);
      setStatus({
        message: value === null ? '尚未配置 AI 服务。' : '设置已读取，请刷新模型列表。',
        error: false,
      });
    } catch (failure) {
      if (!isCurrent(token)) return;
      applyConfig(null);
      setStatus({ message: errorLabel(failure), error: true });
    } finally {
      if (isCurrent(token)) setStorageBusy(false);
    }
  }
  function deactivate() {
    visible.current = false;
    stopOperation();
    configRef.current = null;
    modelsSource.current = null;
    if (!mounted.current) return;
    setConfig(null);
    setApiKey('');
    setModels([]);
    setText('');
    setConversation([]);
    setSettingsOpen(false);
    setStorageBusy(false);
    setForeground(false);
    setStatus({ message: '工作区已暂停；返回后重新读取设置。', error: false });
  }
  function updateVisibility() {
    const next =
      activeRef.current &&
      AppState.isAvailable &&
      AppState.currentState === 'active' &&
      focusRef.current;
    if (!next) {
      deactivate();
      return;
    }
    if (!visible.current) {
      visible.current = true;
      setForeground(true);
      void reloadConfig();
    }
  }
  useEffect(() => {
    mounted.current = true;
    let listening = true;
    const listeners = AppState.isAvailable
      ? [
          AppState.addEventListener('change', () => {
            if (listening) updateVisibility();
          }),
        ]
      : [];
    if (AppState.isAvailable && Platform.OS === 'android') {
      listeners.push(
        AppState.addEventListener('blur', () => {
          if (!listening) return;
          focusRef.current = false;
          updateVisibility();
        }),
      );
      listeners.push(
        AppState.addEventListener('focus', () => {
          if (!listening) return;
          focusRef.current = true;
          updateVisibility();
        }),
      );
    }
    updateVisibility();
    return () => {
      listening = false;
      mounted.current = false;
      visible.current = false;
      stopOperation();
      configRef.current = null;
      modelsSource.current = null;
      for (const listener of listeners) listener.remove();
    };
    // Each setup owns its native subscriptions and request epoch.
  }, []);
  useEffect(() => {
    updateVisibility();
  }, [active]);

  function clearForSettingsChange() {
    stopOperation();
    modelsSource.current = null;
    setModels([]);
    setModel('');
    setConversation([]);
    setStatus({ message: '设置已修改，请读取模型并保存。', error: false });
  }
  function openSettings() {
    if (!canUse() || storageBusy) return;
    stopOperation();
    const current = configRef.current;
    setEndpoint(current?.endpoint ?? '');
    setApiKey(current?.apiKey ?? '');
    setModel(current?.model ?? '');
    setEffort(current?.effort ?? 'default');
    setSettingsOpen(true);
  }
  function closeSettings() {
    stopOperation();
    const current = configRef.current;
    if (
      modelsSource.current?.endpoint !== current?.endpoint ||
      modelsSource.current?.apiKey !== current?.apiKey
    ) {
      modelsSource.current = null;
      setModels([]);
    }
    setEndpoint(current?.endpoint ?? '');
    setModel(current?.model ?? '');
    setEffort(current?.effort ?? 'default');
    setApiKey('');
    setSettingsOpen(false);
  }
  async function loadModels(useDraft: boolean) {
    if (!canUse() || storageBusy) return;
    stopOperation();
    const token = epoch.current;
    const chosen = useDraft ? { endpoint, apiKey, model, effort } : configRef.current;
    if (chosen === null) {
      setStatus({ message: '请先配置 AI 地址与密钥。', error: true });
      return;
    }
    let id: number;
    try {
      id = allocateAiRequestId();
    } catch (failure) {
      setStatus({ message: errorLabel(failure), error: true });
      return;
    }
    const pending: Operation = { id, epoch: token, kind: 'models' };
    operationRef.current = pending;
    setOperation(pending);
    setModels([]);
    modelsSource.current = null;
    setStatus({ message: '正在读取服务实际提供的模型…', error: false });
    try {
      const result = await listAiModels(chosen, aiNativeTransport, id);
      if (!isCurrent(token) || operationRef.current !== pending) return;
      if (result.some((name) => name.includes(chosen.apiKey)))
        throw new AiClientError('SECRET_INPUT');
      setModels(result);
      modelsSource.current = {
        endpoint: normalizeAiEndpoint(chosen.endpoint),
        apiKey: chosen.apiKey,
      };
      if (!result.includes(model)) setModel('');
      setStatus({
        message:
          result.length === 0 ? '服务没有提供可选模型。' : `已读取 ${result.length} 个模型。`,
        error: false,
      });
    } catch (failure) {
      if (isCurrent(token) && operationRef.current === pending)
        setStatus({ message: errorLabel(failure), error: true });
    } finally {
      if (isCurrent(token) && operationRef.current === pending) {
        operationRef.current = null;
        setOperation(null);
      }
    }
  }
  async function saveSettings() {
    if (!canUse() || storageBusy) return;
    stopOperation();
    const token = epoch.current;
    let next: AiConfig;
    try {
      next = { endpoint: normalizeAiEndpoint(endpoint), apiKey, model, effort };
    } catch (failure) {
      setStatus({ message: errorLabel(failure), error: true });
      return;
    }
    setStorageBusy(true);
    setStatus({ message: '正在保存到系统安全存储…', error: false });
    try {
      await writeAiConfig(next);
      if (!isCurrent(token)) return;
      applyConfig(next);
      setConversation([]);
      setSettingsOpen(false);
      setStatus({ message: 'AI 设置已保存到本机。', error: false });
    } catch (failure) {
      if (isCurrent(token)) setStatus({ message: errorLabel(failure), error: true });
    } finally {
      if (isCurrent(token)) setStorageBusy(false);
    }
  }
  async function deleteSettings() {
    if (!canUse() || storageBusy) return;
    stopOperation();
    const token = epoch.current;
    setStorageBusy(true);
    setStatus({ message: '正在删除系统保存的 AI 设置…', error: false });
    try {
      await clearAiConfig();
      if (!isCurrent(token)) return;
      applyConfig(null);
      modelsSource.current = null;
      setModels([]);
      setConversation([]);
      setText('');
      setStatus({ message: 'AI 设置已删除。', error: false });
    } catch (failure) {
      if (isCurrent(token)) setStatus({ message: errorLabel(failure), error: true });
    } finally {
      if (isCurrent(token)) setStorageBusy(false);
    }
  }
  async function send() {
    const chosen = configRef.current;
    if (
      !canUse() ||
      storageBusy ||
      operationRef.current !== null ||
      chosen === null ||
      !isTextModelCandidate(chosen.model) ||
      modelsSource.current?.endpoint !== chosen.endpoint ||
      modelsSource.current?.apiKey !== chosen.apiKey ||
      !models.includes(chosen.model) ||
      !text.trim()
    )
      return;
    stopOperation();
    const token = epoch.current;
    let id: number;
    try {
      id = allocateAiRequestId();
    } catch (failure) {
      setStatus({ message: errorLabel(failure), error: true });
      return;
    }
    const pending: Operation = { id, epoch: token, kind: 'chat' };
    const next: ChatMessage[] = [...messagesRef.current, { role: 'user', content: text.trim() }];
    operationRef.current = pending;
    setOperation(pending);
    setStatus({ message: '正在等待 AI 的完整文本回复…', error: false });
    try {
      // The pure client performs secret/message checks before native HTTP.
      const resultPromise = sendAiChat(chosen, next, aiNativeTransport, id);
      setText('');
      const result = await resultPromise;
      if (!isCurrent(token) || operationRef.current !== pending) return;
      if (result.responseModel.includes(chosen.apiKey) || result.text.includes(chosen.apiKey))
        throw new AiClientError('SECRET_INPUT');
      setConversation([...next, { role: 'assistant', content: result.text }]);
      setStatus({ message: `AI 已回复 · ${result.responseModel}`, error: false });
    } catch (failure) {
      if (isCurrent(token) && operationRef.current === pending) {
        if (failure instanceof AiClientError && failure.code !== 'SECRET_INPUT') {
          setText(next[next.length - 1]!.content);
        }
        setStatus({ message: errorLabel(failure), error: true });
      }
    } finally {
      if (isCurrent(token) && operationRef.current === pending) {
        operationRef.current = null;
        setOperation(null);
      }
    }
  }
  const running = operation !== null;
  return (
    <View style={styles.panel} testID="ai-chat-panel">
      <View style={styles.heading}>
        <Text style={styles.title}>你的 AI 助理</Text>
        <Text style={styles.badge}>文字对话</Text>
      </View>
      <Text style={styles.description}>
        {config === null
          ? '配置你的 AI 服务，选择模型，开始对话。'
          : `${config.model || '尚未选择模型'} · 思考 ${effortLabels[config.effort]}`}
      </Text>
      <View style={styles.actions}>
        <Action
          id="ai-open-settings"
          label="AI 设置"
          onPress={openSettings}
          secondary
          disabled={!foreground || storageBusy || settingsOpen}
        />
        {config !== null && !settingsOpen && (
          <Action
            id="ai-refresh-models"
            label="刷新模型"
            onPress={() => void loadModels(false)}
            secondary
            disabled={!foreground || storageBusy || running}
          />
        )}
      </View>
      {!settingsOpen && (
        <>
          <View accessibilityLiveRegion="polite" style={styles.status}>
            <Text style={[styles.caption, status.error && styles.error]}>{status.message}</Text>
            {(running || storageBusy) && (
              <ActivityIndicator color={colors.action} accessibilityLabel="AI 操作进行中" />
            )}
          </View>
          {messages.map((message, index) => (
            <View
              key={index}
              style={[styles.message, message.role === 'user' && styles.userMessage]}
            >
              <Text style={styles.messageLabel}>
                {message.role === 'user' ? '你' : 'AI · 生成文本'}
              </Text>
              <Text selectable style={styles.messageText}>
                {message.content}
              </Text>
            </View>
          ))}
          <TextInput
            testID="ai-message-input"
            accessibilityLabel="AI 消息输入"
            multiline
            value={text}
            onChangeText={setText}
            editable={foreground && !running && !storageBusy}
            maxLength={8000}
            placeholder="输入你的问题"
            placeholderTextColor={colors.secondaryText}
            style={styles.composer}
          />
          <View style={styles.actions}>
            <Action
              id="ai-send"
              label="发送"
              onPress={() => void send()}
              disabled={
                !foreground ||
                running ||
                storageBusy ||
                !text.trim() ||
                config === null ||
                !isTextModelCandidate(config.model) ||
                modelsSource.current?.endpoint !== config.endpoint ||
                modelsSource.current?.apiKey !== config.apiKey ||
                !models.includes(config.model)
              }
            />
            {running && (
              <Action
                id="ai-cancel"
                label="取消"
                onPress={() => {
                  stopOperation();
                  setStatus({ message: '已停止等待，旧回复不会更新对话。', error: false });
                }}
                secondary
              />
            )}
            {messages.length > 0 && (
              <Action
                id="ai-clear-chat"
                label="清空对话"
                onPress={() => {
                  stopOperation();
                  setConversation([]);
                  setText('');
                  setStatus({ message: '本次对话已清空。', error: false });
                }}
                secondary
              />
            )}
          </View>
          <Text style={styles.caption}>
            对话仅保留在本次前台工作区。AI 文本不代表链上结果，交易仍需逐笔确认。
          </Text>
        </>
      )}
      {settingsOpen && foreground && (
        <View style={styles.settings} testID="ai-settings-panel">
          <View style={styles.settingsHeader}>
            <Text style={styles.title}>AI 服务设置</Text>
            <Action id="ai-close-settings" label="关闭" onPress={closeSettings} secondary />
          </View>
          <View style={styles.settingsContent}>
            <Text style={styles.label}>服务地址</Text>
            <TextInput
              testID="ai-endpoint-input"
              accessibilityLabel="AI 服务地址"
              value={endpoint}
              onChangeText={(value) => {
                clearForSettingsChange();
                // A different service never inherits the previous credential.
                setApiKey('');
                setEndpoint(value);
              }}
              editable={!storageBusy}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="https://… 或 http://127.0.0.1:8317"
              placeholderTextColor={colors.secondaryText}
              style={styles.input}
            />
            <Text style={styles.label}>API 密钥</Text>
            <TextInput
              testID="ai-key-input"
              accessibilityLabel="API 密钥，密码输入"
              value={apiKey}
              onChangeText={(value) => {
                clearForSettingsChange();
                setApiKey(value);
              }}
              editable={!storageBusy}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              importantForAutofill="no"
              placeholder="输入服务密钥"
              placeholderTextColor={colors.secondaryText}
              style={styles.input}
            />
            <Text style={styles.caption}>
              密钥保存在本机系统安全存储，不加入聊天或日志。回环 HTTP 仅用于本机开发服务。
            </Text>
            <Action
              id="ai-load-models"
              label="读取可用模型"
              onPress={() => void loadModels(true)}
              secondary
              disabled={!endpoint.trim() || !apiKey || !foreground || storageBusy || running}
            />
            {running && (
              <Action
                id="ai-cancel"
                label="取消请求"
                onPress={() => {
                  stopOperation();
                  setStatus({ message: '已停止等待，旧回复不会更新模型。', error: false });
                }}
                secondary
              />
            )}
            <Text style={styles.label}>模型</Text>
            {models.length === 0 ? (
              <Text style={styles.caption}>尚未取得模型列表，请从服务读取。</Text>
            ) : (
              <View style={styles.choices}>
                {models.map((name) => (
                  <Pressable
                    key={name}
                    testID={`ai-model-${name}`}
                    accessibilityRole="button"
                    accessibilityLabel={`选择模型 ${name}`}
                    accessibilityState={{
                      selected: model === name,
                      disabled: storageBusy || !isTextModelCandidate(name),
                    }}
                    disabled={storageBusy || !isTextModelCandidate(name)}
                    onPress={() => {
                      stopOperation();
                      setConversation([]);
                      setModel(name);
                    }}
                    style={({ pressed }) => [
                      styles.choice,
                      model === name && styles.selectedChoice,
                      !isTextModelCandidate(name) && styles.disabledChoice,
                      pressed && styles.pressedChoice,
                    ]}
                  >
                    <Text style={[styles.choiceText, model === name && styles.selectedChoiceText]}>
                      {name}
                      {!isTextModelCandidate(name) ? ' · 非文本候选' : ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            <Text style={styles.label}>思考程度</Text>
            <Text style={styles.caption}>
              默认不发送思考参数。其他选项由服务决定是否支持，拒绝后不会自动降级。
            </Text>
            <View style={styles.choices}>
              {efforts.map((value) => (
                <Pressable
                  key={value}
                  testID={`ai-effort-${value}`}
                  accessibilityRole="button"
                  accessibilityLabel={`思考程度 ${effortLabels[value]}`}
                  accessibilityState={{ selected: effort === value, disabled: storageBusy }}
                  disabled={storageBusy}
                  onPress={() => {
                    stopOperation();
                    setConversation([]);
                    setEffort(value);
                  }}
                  style={({ pressed }) => [
                    styles.choice,
                    effort === value && styles.selectedChoice,
                    pressed && styles.pressedChoice,
                  ]}
                >
                  <Text style={[styles.choiceText, effort === value && styles.selectedChoiceText]}>
                    {effortLabels[value]}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View accessibilityLiveRegion="polite" style={styles.status}>
              <Text style={[styles.description, status.error && styles.error]}>
                {status.message}
              </Text>
              {(running || storageBusy) && (
                <ActivityIndicator color={colors.action} accessibilityLabel="AI 设置操作进行中" />
              )}
            </View>
            <View style={styles.actions}>
              <Action
                id="ai-save-settings"
                label={storageBusy ? '处理中…' : '保存设置'}
                onPress={() => void saveSettings()}
                disabled={
                  !foreground ||
                  storageBusy ||
                  !endpoint.trim() ||
                  !apiKey ||
                  (model !== '' && !isTextModelCandidate(model))
                }
              />
              <Action
                id="ai-delete-settings"
                label="删除设置"
                onPress={() => void deleteSettings()}
                secondary
                disabled={!foreground || storageBusy}
              />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  panel: {
    padding: 20,
    gap: 14,
    borderRadius: geometry.walletInputRadius,
    backgroundColor: colors.surface,
    borderColor: colors.soft,
    borderWidth: 1,
  },
  heading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { color: colors.text, fontSize: 22, lineHeight: 30, fontWeight: '600' },
  badge: {
    color: colors.secondaryText,
    fontSize: 12,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  description: { color: colors.secondaryText, fontSize: 14, lineHeight: 22 },
  caption: { color: colors.secondaryText, fontSize: 12, lineHeight: 19 },
  label: { color: colors.text, fontSize: 15, lineHeight: 23, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  status: { gap: 8 },
  error: { color: colors.text, fontWeight: '600' },
  input: {
    minHeight: 52,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    backgroundColor: colors.surface,
    fontSize: 16,
  },
  composer: {
    minHeight: 96,
    maxHeight: 200,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    backgroundColor: colors.background,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  message: { gap: 7, borderRadius: 18, padding: 16, backgroundColor: colors.background },
  userMessage: { borderColor: colors.soft, borderWidth: 1, backgroundColor: colors.surface },
  messageLabel: { color: colors.secondaryText, fontSize: 12, fontWeight: '600' },
  messageText: { color: colors.text, fontSize: 16, lineHeight: 25 },
  settings: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.soft,
    backgroundColor: colors.background,
    padding: 16,
    gap: 16,
  },
  settingsHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  settingsContent: { gap: 14 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  selectedChoice: { backgroundColor: colors.accent, borderColor: colors.accent },
  disabledChoice: { opacity: 0.5 },
  pressedChoice: { opacity: 0.7 },
  choiceText: { color: colors.text, fontSize: 14 },
  selectedChoiceText: { color: colors.onAccent, fontWeight: '600' },
});
