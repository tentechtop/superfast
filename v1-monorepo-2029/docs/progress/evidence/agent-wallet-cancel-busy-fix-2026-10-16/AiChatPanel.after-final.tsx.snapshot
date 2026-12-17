import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AiClientError,
  isTextModelCandidate,
  listAiModels,
  normalizeAiEndpoint,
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
import { colors as studioColors, geometry } from './theme';
import { agentColors } from './agentTheme';
import { WalletIcon } from './WalletIcon';
import { PagedText } from './PagedText';
import { aiProviders, providerForEndpoint, type AiProviderId } from './aiProviders';
import {
  createWork,
  createAgentStorageBusyOwner,
  createAgentWorkWriteFence,
  decideMemory,
  replaceWalletAction,
  runWork,
  type AgentData,
} from './agentWork';
import { readAgentData, writeAgentData } from './agentWorkNative';
import { createAgentWalletActions, type AgentWalletTarget } from './agentWalletActions';
import { AgentWorkPanel } from './AgentWorkPanel';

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

/** Presentation receives public state and actions, never API credentials. */
export type AiChatView = {
  work: {
    activeId: string | null;
    data: AgentData | null;
    resume(id: string): void;
    decide(id: string, approve: boolean): void;
    deleteMemory(id: string): void;
    deleteTask(id: string): void;
    inspectWalletAction(id: string): void;
    cancelWalletAction(taskId: string, id: string): void;
    resumeWalletAction(taskId: string, id: string): void;
    openWallet(target: AgentWalletTarget): void;
    reload(): void;
  };
  text: string;
  setText: (value: string) => void;
  messages: readonly ChatMessage[];
  configured: boolean;
  model: string;
  busy: boolean;
  foreground: boolean;
  modelListReady: boolean;
  status: Status;
  send: () => void;
  cancel: () => void;
  openSettings: () => void;
  refreshModels: () => void;
};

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
    RESPONSE_LIMIT: '服务响应未能完整接收，请重试。',
    MEMORY: '设备内存不足，本次未接收完整结果。',
    INCOMPLETE: '服务没有返回完整文本，本次未接受。',
    MODEL_MISMATCH: '服务返回的模型与选择不符，本次未接受。',
    STORAGE: '系统安全存储操作失败，设置未确认保存。',
    SEARCH_UNAVAILABLE: '当前提供商尚未接入联网搜索，请选择支持搜索的 OpenAI 模型。',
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

/** Shared Agent orchestration; wallet tools expose public intents, never signing authority. */
export function AiChatPanel({
  active = true,
  render,
  onWalletNavigate,
}: {
  active?: boolean;
  render?: (view: AiChatView) => ReactNode;
  onWalletNavigate?: (target: AgentWalletTarget) => void;
}) {
  const colors = render ? agentColors : studioColors;
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [keyboard, setKeyboard] = useState(Keyboard.isVisible);
  const [config, setConfig] = useState<AiConfig | null>(null);
  const configRef = useRef<AiConfig | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const modelsSource = useRef<{ endpoint: string; apiKey: string } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [agentData, setAgentData] = useState<AgentData | null>(null);
  const agentDataRef = useRef<AgentData | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [endpoint, setEndpoint] = useState('');
  const [provider, setProvider] = useState<AiProviderId | null>(null);
  const [providerPicker, setProviderPicker] = useState(true);
  const [modelSearch, setModelSearch] = useState('');
  const [modelPage, setModelPage] = useState(0);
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
  const storageBusyOwner = useRef(
    createAgentStorageBusyOwner((busy) => {
      if (mounted.current) setStorageBusy(busy);
    }),
  );
  const [status, setStatus] = useState<Status>({ message: '正在读取本机 AI 设置…', error: false });
  const workWriteBusy = useRef(false);
  const workWriteFence = useRef(createAgentWorkWriteFence());
  const navigation = useRef<AgentWalletTarget | null>(null);
  const navigateRef = useRef(onWalletNavigate);
  navigateRef.current = onWalletNavigate;
  const wallet = useRef<ReturnType<typeof createAgentWalletActions> | null>(null);
  if (wallet.current === null)
    wallet.current = createAgentWalletActions({
      navigate(target) {
        if (!navigateRef.current) throw new Error('UI_UNAVAILABLE');
        navigation.current = target;
      },
    });

  function setConversation(next: ChatMessage[]) {
    messagesRef.current = next;
    setMessages(next);
  }
  function stopOperation() {
    epoch.current++;
    storageBusyOwner.current.cancel();
    wallet.current?.invalidate('cancelled');
    navigation.current = null;
    if (workWriteFence.current.pending()) {
      agentDataRef.current = null;
      if (mounted.current) setAgentData(null);
    }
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
    setProvider(value ? providerForEndpoint(value.endpoint) : null);
    setProviderPicker(value === null);
    setApiKey(value?.apiKey ?? '');
    setModel(value?.model ?? '');
    setEffort(value?.effort ?? 'default');
  }
  async function reloadConfig() {
    stopOperation();
    if (workWriteFence.current.pending()) {
      setStatus({ message: '保存结果尚未确认，请稍后重新读取进度', error: true });
      return;
    }
    const busyOwner = storageBusyOwner.current.begin();
    if (busyOwner === null) return;
    agentDataRef.current = null;
    setAgentData(null);
    const token = epoch.current;
    setStatus({ message: '正在读取系统安全存储…', error: false });
    try {
      const [value, work] = await Promise.all([readAiConfig(), readAgentData()]);
      if (!isCurrent(token)) return;
      applyConfig(value);
      agentDataRef.current = work;
      setAgentData(work);
      if (work) setConversation(work.tasks.at(-1)?.messages ?? []);
      if (work) setActiveTaskId(work.tasks.at(-1)?.id ?? null);
      setStatus({
        message: value === null ? '尚未配置 AI 服务。' : '设置已读取，请刷新模型列表。',
        error: false,
      });
    } catch (failure) {
      if (!isCurrent(token)) return;
      applyConfig(null);
      setStatus({ message: errorLabel(failure), error: true });
    } finally {
      storageBusyOwner.current.finish(busyOwner);
    }
  }
  async function persistWork(owner: AgentData, next: AgentData, current: () => boolean) {
    return workWriteFence.current.write({
      owner,
      next,
      current,
      commit: writeAgentData,
      cached: () => agentDataRef.current,
      accept(saved) {
        agentDataRef.current = saved;
        setAgentData(saved);
      },
      invalidate(expected) {
        if (agentDataRef.current === expected) {
          agentDataRef.current = null;
          if (mounted.current) setAgentData(null);
        }
      },
    });
  }
  function deactivate() {
    visible.current = false;
    stopOperation();
    configRef.current = null;
    modelsSource.current = null;
    agentDataRef.current = null;
    if (!mounted.current) return;
    setConfig(null);
    setAgentData(null);
    setApiKey('');
    setModels([]);
    setModelSearch('');
    setText('');
    setConversation([]);
    setSettingsOpen(false);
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

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  useEffect(() => {
    if (!render || !settingsOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeSettings();
      return true;
    });
    return () => subscription.remove();
  }, [render, settingsOpen]);

  function clearForSettingsChange() {
    stopOperation();
    modelsSource.current = null;
    setModels([]);
    setModel('');
    setConversation([]);
    setStatus({ message: '设置已修改，请读取模型并保存。', error: false });
  }
  function openSettings() {
    if (!canUse() || storageBusy || storageBusyOwner.current.active()) return;
    stopOperation();
    const current = configRef.current;
    setEndpoint(current?.endpoint ?? '');
    setProvider(current ? providerForEndpoint(current.endpoint) : null);
    setProviderPicker(current === null);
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
    if (!canUse() || storageBusy || storageBusyOwner.current.active()) return;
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
    setModelPage(0);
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
    if (!canUse() || storageBusy || storageBusyOwner.current.active()) return;
    stopOperation();
    const token = epoch.current;
    let next: AiConfig;
    try {
      next = { endpoint: normalizeAiEndpoint(endpoint), apiKey, model, effort };
    } catch (failure) {
      setStatus({ message: errorLabel(failure), error: true });
      return;
    }
    const busyOwner = storageBusyOwner.current.begin();
    if (busyOwner === null) return;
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
      storageBusyOwner.current.finish(busyOwner);
    }
  }
  async function deleteSettings() {
    if (!canUse() || storageBusy || storageBusyOwner.current.active()) return;
    stopOperation();
    const token = epoch.current;
    const busyOwner = storageBusyOwner.current.begin();
    if (busyOwner === null) return;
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
      storageBusyOwner.current.finish(busyOwner);
    }
  }
  async function send() {
    const chosen = configRef.current;
    if (
      !canUse() ||
      storageBusy ||
      storageBusyOwner.current.active() ||
      operationRef.current !== null ||
      chosen === null ||
      !isTextModelCandidate(chosen.model) ||
      modelsSource.current?.endpoint !== chosen.endpoint ||
      modelsSource.current?.apiKey !== chosen.apiKey ||
      !models.includes(chosen.model) ||
      !text.trim()
    )
      return;
    void executeWork(undefined, text.trim());
  }
  async function executeWork(taskId?: string, prompt?: string) {
    const chosen = configRef.current,
      stored = agentDataRef.current;
    if (
      !canUse() ||
      storageBusy ||
      storageBusyOwner.current.active() ||
      workWriteBusy.current ||
      operationRef.current ||
      !chosen ||
      !stored
    )
      return;
    stopOperation();
    const token = epoch.current;
    const pending: Operation = { id: allocateAiRequestId(), epoch: token, kind: 'chat' };
    operationRef.current = pending;
    setOperation(pending);
    setStatus({ message: '正在处理任务…', error: false });
    let navigationAfterSave: AgentWalletTarget | null = null;
    async function save(next: AgentData): Promise<AgentData> {
      if (!isCurrent(token) || operationRef.current !== pending || !agentDataRef.current)
        throw new AiClientError('CANCELLED');
      const saved = await persistWork(
        agentDataRef.current,
        next,
        () => isCurrent(token) && operationRef.current === pending,
      );
      if (!isCurrent(token) || operationRef.current !== pending)
        throw new AiClientError('CANCELLED');
      agentDataRef.current = saved;
      setAgentData(saved);
      const task = saved.tasks.find((t) => t.id === taskId);
      if (task) setConversation(task.messages);
      return saved;
    }
    try {
      let data = stored;
      if (!taskId) {
        taskId = `work-${Date.now()}-${pending.id}`;
        setActiveTaskId(taskId);
        data = await save(createWork(data, chosen, prompt ?? '', taskId, messagesRef.current));
        setText('');
      }
      setActiveTaskId(taskId);
      data = await runWork({
        data,
        taskId,
        config: chosen,
        transport: aiNativeTransport,
        nextRequestId: () => {
          pending.id = allocateAiRequestId();
          return pending.id;
        },
        current: () => isCurrent(token) && operationRef.current === pending,
        save,
        wallet: wallet.current!,
        status: (message) => {
          if (isCurrent(token)) setStatus({ message, error: false });
        },
      });
      if (!isCurrent(token) || operationRef.current !== pending) return;
      const task = data.tasks.find((t) => t.id === taskId);
      navigationAfterSave = navigation.current;
      setStatus({
        message:
          task?.status === 'completed'
            ? '本轮回复已保存'
            : task?.status === 'awaiting_confirmation'
              ? '请确认是否保存记忆'
              : task?.walletActions.length
                ? '钱包动作已保存，请查看任务卡'
                : '进度已保存，可继续任务',
        error: false,
      });
    } catch (failure) {
      if (isCurrent(token) && operationRef.current === pending)
        setStatus({
          message:
            agentDataRef.current === null ? '保存未确认，请重新读取本机进度' : errorLabel(failure),
          error: true,
        });
    } finally {
      if (isCurrent(token) && operationRef.current === pending) {
        operationRef.current = null;
        setOperation(null);
        navigation.current = null;
        if (navigationAfterSave !== null) navigateRef.current?.(navigationAfterSave);
      }
    }
  }
  async function changeWork(change: (data: AgentData) => AgentData) {
    if (
      !canUse() ||
      storageBusy ||
      storageBusyOwner.current.active() ||
      workWriteBusy.current ||
      operationRef.current ||
      !agentDataRef.current
    )
      return;
    const token = epoch.current;
    const busyOwner = storageBusyOwner.current.begin();
    if (busyOwner === null) return;
    workWriteBusy.current = true;
    try {
      const saved = await persistWork(agentDataRef.current, change(agentDataRef.current), () =>
        isCurrent(token),
      );
      if (!isCurrent(token)) return;
      agentDataRef.current = saved;
      setAgentData(saved);
      if (activeTaskId !== null && !saved.tasks.some((task) => task.id === activeTaskId)) {
        setConversation([]);
        setActiveTaskId(null);
      }
      setStatus({ message: '已保存到本机', error: false });
    } catch {
      if (isCurrent(token)) {
        agentDataRef.current = null;
        setAgentData(null);
        setStatus({ message: '保存未确认，请重新读取本机进度', error: true });
      }
    } finally {
      workWriteBusy.current = false;
      storageBusyOwner.current.finish(busyOwner);
    }
  }
  async function changeWalletAction(taskId: string, id: string, mode: 'cancel' | 'resume') {
    if (
      !canUse() ||
      storageBusy ||
      storageBusyOwner.current.active() ||
      workWriteBusy.current ||
      operationRef.current ||
      !agentDataRef.current
    )
      return;
    const initial = agentDataRef.current,
      token = epoch.current;
    const action = initial.tasks
      .find((t) => t.id === taskId)
      ?.walletActions.find((a) => a.id === id);
    if (!action) return;
    const busyOwner = storageBusyOwner.current.begin();
    if (busyOwner === null) return;
    workWriteBusy.current = true;
    setStatus({ message: mode === 'cancel' ? '正在取消本地动作…' : '正在重新检查…', error: false });
    try {
      const next =
        mode === 'cancel'
          ? wallet.current!.cancel(action)
          : await wallet.current!.resume(action, () => isCurrent(token));
      if (!isCurrent(token)) return;
      const saved = await persistWork(initial, replaceWalletAction(initial, taskId, next), () =>
        isCurrent(token),
      );
      if (!isCurrent(token)) return;
      agentDataRef.current = saved;
      setAgentData(saved);
      setStatus({ message: next.title, error: false });
      const target = navigation.current;
      navigation.current = null;
      if (target !== null) navigateRef.current?.(target);
    } catch {
      if (isCurrent(token)) {
        navigation.current = null;
        agentDataRef.current = null;
        setAgentData(null);
        setStatus({ message: '保存未确认，请重新读取本机进度', error: true });
      }
    } finally {
      workWriteBusy.current = false;
      storageBusyOwner.current.finish(busyOwner);
    }
  }
  const running = operation !== null;
  const filteredModels = useMemo(
    () => models.filter((name) => name.toLowerCase().includes(modelSearch.toLowerCase())),
    [models, modelSearch],
  );
  const modelPageCount = Math.max(1, Math.ceil(filteredModels.length / 60));
  const visibleModelPage = Math.min(modelPage, modelPageCount - 1);
  const settingsPanel = (
    <View style={styles.settings} testID="ai-settings-panel">
      {render && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="返回 Agent"
          onPress={closeSettings}
          style={({ pressed }) => [styles.back, pressed && styles.pressedChoice]}
        >
          <WalletIcon name="back" color={colors.accent} size={20} />
          <Text style={styles.backText}>返回 Agent</Text>
        </Pressable>
      )}
      <View style={styles.settingsHeader}>
        <Text style={styles.title}>AI 服务设置</Text>
        {!render && (
          <Action
            appearance={render ? 'agent' : 'studio'}
            id="ai-close-settings"
            label="关闭"
            onPress={closeSettings}
            secondary
          />
        )}
      </View>
      <View style={styles.settingsContent}>
        <Text style={styles.label}>模型提供商</Text>
        {providerPicker || provider === null ? (
          <View style={styles.providerGrid}>
            {aiProviders.map((item) => (
              <Pressable
                key={item.id}
                testID={`ai-provider-${item.id}`}
                accessibilityRole="button"
                accessibilityLabel={`选择 ${item.name}`}
                accessibilityState={{ selected: provider === item.id, disabled: storageBusy }}
                disabled={storageBusy}
                onPress={() => {
                  const target = item.id === 'custom' ? endpoint : item.endpoint;
                  if (target !== endpoint) {
                    clearForSettingsChange();
                    setApiKey('');
                    setEndpoint(target);
                  }
                  setProvider(item.id);
                  setProviderPicker(false);
                }}
                style={({ pressed }) => [
                  styles.providerCard,
                  provider === item.id && styles.providerSelected,
                  storageBusy && styles.disabledChoice,
                  pressed && styles.pressedChoice,
                ]}
              >
                <View style={styles.providerMark}>
                  <WalletIcon
                    name={item.icon}
                    color={provider === item.id ? colors.accent : colors.text}
                    size={24}
                  />
                </View>
                <Text style={styles.providerName}>{item.name}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Pressable
            testID="ai-change-provider"
            accessibilityRole="button"
            accessibilityLabel="更换模型提供商"
            disabled={storageBusy}
            onPress={() => setProviderPicker(true)}
            style={styles.providerSummary}
          >
            <Text style={styles.label}>
              {aiProviders.find((item) => item.id === provider)?.name}
            </Text>
            <Text style={styles.caption}>更换 ›</Text>
          </Pressable>
        )}
        {provider !== null && !providerPicker && (
          <>
            {provider === 'custom' ? (
              <>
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
                  selectionColor={colors.accent}
                />
              </>
            ) : (
              <Text style={styles.caption}>{endpoint}/v1</Text>
            )}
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
              selectionColor={colors.accent}
            />
            <Text style={styles.caption}>密钥仅存本机</Text>
            <Action
              appearance={render ? 'agent' : 'studio'}
              id="ai-load-models"
              label="读取可用模型"
              onPress={() => void loadModels(true)}
              secondary
              disabled={!endpoint.trim() || !apiKey || !foreground || storageBusy || running}
            />
            {running && (
              <Action
                appearance={render ? 'agent' : 'studio'}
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
              <Text style={styles.caption}>请先读取模型</Text>
            ) : (
              <>
                <TextInput
                  testID="ai-model-search"
                  accessibilityLabel="搜索模型"
                  placeholder="搜索模型"
                  placeholderTextColor={colors.secondaryText}
                  value={modelSearch}
                  onChangeText={(value) => {
                    setModelSearch(value);
                    setModelPage(0);
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.input}
                  selectionColor={colors.accent}
                />
                <View style={styles.choices}>
                  {filteredModels
                    .slice(visibleModelPage * 60, (visibleModelPage + 1) * 60)
                    .map((name) => (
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
                        <Text
                          style={[styles.choiceText, model === name && styles.selectedChoiceText]}
                        >
                          {name}
                          {!isTextModelCandidate(name) ? ' · 非文本候选' : ''}
                        </Text>
                      </Pressable>
                    ))}
                </View>
                {modelPageCount > 1 && (
                  <View style={styles.status}>
                    <Text style={styles.caption}>
                      第 {visibleModelPage + 1} / {modelPageCount} 页 · {filteredModels.length}{' '}
                      个模型
                    </Text>
                    <View style={styles.actions}>
                      <Action
                        appearance={render ? 'agent' : 'studio'}
                        id="ai-model-prev"
                        label="上一页"
                        secondary
                        disabled={visibleModelPage === 0}
                        onPress={() => setModelPage(visibleModelPage - 1)}
                      />
                      <Action
                        appearance={render ? 'agent' : 'studio'}
                        id="ai-model-next"
                        label="下一页"
                        secondary
                        disabled={visibleModelPage === modelPageCount - 1}
                        onPress={() => setModelPage(visibleModelPage + 1)}
                      />
                    </View>
                  </View>
                )}
              </>
            )}
            <Text style={styles.label}>思考程度</Text>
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
                appearance={render ? 'agent' : 'studio'}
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
                appearance={render ? 'agent' : 'studio'}
                id="ai-delete-settings"
                label="删除设置"
                onPress={() => void deleteSettings()}
                secondary
                disabled={!foreground || storageBusy}
              />
            </View>
          </>
        )}
      </View>
    </View>
  );
  if (render && settingsOpen && foreground)
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <StatusBar barStyle="light-content" />
        <KeyboardAvoidingView
          behavior="padding"
          enabled={Platform.OS !== 'android' || keyboard}
          style={{ flex: 1 }}
        >
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20 }}>
            {settingsPanel}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  const view: AiChatView = {
    work: {
      data: agentData,
      activeId: activeTaskId,
      resume: (id) => {
        void executeWork(id);
      },
      decide: (id, approve) => {
        void changeWork((data) => decideMemory(data, id, approve));
      },
      deleteMemory: (id) => {
        void changeWork((data) => ({
          ...data,
          memories: data.memories.filter((m) => m.id !== id),
        }));
      },
      deleteTask: (id) => {
        void changeWork((data) => ({
          ...data,
          tasks: data.tasks.filter((t) => t.id !== id),
        }));
      },
      inspectWalletAction: (id) => {
        if (!canUse()) return;
        const action = agentDataRef.current?.tasks
          .flatMap((t) => t.walletActions)
          .find((a) => a.id === id);
        if (action) setStatus({ message: action.title, error: false });
      },
      cancelWalletAction: (taskId, id) => {
        void changeWalletAction(taskId, id, 'cancel');
      },
      resumeWalletAction: (taskId, id) => {
        void changeWalletAction(taskId, id, 'resume');
      },
      openWallet: (target) => {
        if (!canUse() || operationRef.current || workWriteBusy.current) return;
        if (navigateRef.current) navigateRef.current(target);
        else setStatus({ message: '当前工作区暂无该页面入口', error: true });
      },
      reload: () => {
        if (canUse() && !operationRef.current && !workWriteBusy.current) void reloadConfig();
      },
    },
    text,
    setText,
    messages,
    configured: config !== null,
    model: config?.model ?? '',
    busy: running || storageBusy,
    foreground,
    modelListReady:
      config !== null &&
      modelsSource.current?.endpoint === config.endpoint &&
      modelsSource.current?.apiKey === config.apiKey &&
      models.includes(config.model),
    status,
    send: () => {
      void send();
    },
    openSettings,
    refreshModels: () => {
      void loadModels(false);
    },
    cancel: () => {
      stopOperation();
      setStatus({
        message: workWriteFence.current.pending()
          ? '已停止等待，保存结果需重新读取'
          : '已停止等待，旧回复不会更新对话。',
        error: false,
      });
    },
  };
  if (render) return <>{render(view)}</>;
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
          appearance={render ? 'agent' : 'studio'}
          id="ai-open-settings"
          label="AI 设置"
          onPress={openSettings}
          secondary
          disabled={!foreground || storageBusy || settingsOpen}
        />
        {config !== null && !settingsOpen && (
          <Action
            appearance={render ? 'agent' : 'studio'}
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
          <AgentWorkPanel chat={view} appearance="studio" />
          {messages.map((message, index) => (
            <View
              key={index}
              style={[styles.message, message.role === 'user' && styles.userMessage]}
            >
              <Text style={styles.messageLabel}>
                {message.role === 'user' ? '你' : 'AI · 生成文本'}
              </Text>
              <PagedText text={message.content} style={styles.messageText} />
            </View>
          ))}
          <TextInput
            testID="ai-message-input"
            accessibilityLabel="AI 消息输入"
            multiline
            value={text}
            onChangeText={setText}
            editable={foreground && !running && !storageBusy}
            placeholder="输入你的问题"
            placeholderTextColor={colors.secondaryText}
            style={styles.composer}
          />
          <View style={styles.actions}>
            <Action
              appearance={render ? 'agent' : 'studio'}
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
                appearance={render ? 'agent' : 'studio'}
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
                appearance={render ? 'agent' : 'studio'}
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
      {settingsOpen && foreground && settingsPanel}
    </View>
  );
}
const createStyles = (colors: typeof agentColors) =>
  StyleSheet.create({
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
    back: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      alignSelf: 'flex-start',
    },
    backText: { color: colors.accent, fontSize: 15 },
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
    providerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    providerCard: {
      width: '48%',
      minHeight: 72,
      padding: 12,
      borderRadius: 15,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    providerSelected: { borderColor: colors.action },
    providerMark: {
      width: 30,
      height: 30,
      alignItems: 'center',
      justifyContent: 'center',
    },
    providerName: { color: colors.text, fontSize: 15, flexShrink: 1 },
    providerSummary: {
      minHeight: 52,
      padding: 13,
      borderRadius: 15,
      borderWidth: 1,
      borderColor: colors.border,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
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
