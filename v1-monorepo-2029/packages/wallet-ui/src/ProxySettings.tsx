import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  NativeModules,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WalletIcon } from './WalletIcon';

type ProxyConfig = { enabled: boolean; host: string; port: number };
interface NetworkBridge {
  readProxy(): Promise<string>;
  writeProxy(value: ProxyConfig): Promise<string>;
  testProxy(url: string): Promise<number>;
}
const fresh: ProxyConfig = { enabled: false, host: '', port: 7890 },
  green = '#C7FF33';
function bridge(): NetworkBridge {
  const module = NativeModules.SuperfastWalletNetwork as NetworkBridge | undefined;
  if (
    !module ||
    typeof module.readProxy !== 'function' ||
    typeof module.writeProxy !== 'function' ||
    typeof module.testProxy !== 'function'
  )
    throw new Error('unavailable');
  return module;
}
function parse(text: string): ProxyConfig {
  if (typeof text !== 'string' || text.length > 1024) throw new Error('config');
  const v = JSON.parse(text) as ProxyConfig;
  if (
    Object.keys(v).sort().join(',') !== 'enabled,host,port' ||
    typeof v.enabled !== 'boolean' ||
    typeof v.host !== 'string' ||
    v.host.length > 253 ||
    !Number.isInteger(v.port) ||
    v.port < 1 ||
    v.port > 65535
  )
    throw new Error('config');
  return v;
}
export function ProxySettings({ onClose }: { onClose: () => void }) {
  const [saved, setSaved] = useState(fresh),
    [enabled, setEnabled] = useState(false),
    [host, setHost] = useState(''),
    [port, setPort] = useState('7890');
  const [url, setUrl] = useState('https://example.com/'),
    [busy, setBusy] = useState(true),
    [status, setStatus] = useState('正在读取代理设置…'),
    [confirm, setConfirm] = useState(false),
    [helpOpen, setHelpOpen] = useState(false),
    [available, setAvailable] = useState(false);
  const life = useRef(true),
    epoch = useRef(0),
    abort = useRef<AbortController | null>(null),
    foreground = useRef(AppState.currentState === 'active');
  const dirty =
      enabled !== saved.enabled || host.trim() !== saved.host || port !== String(saved.port),
    dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  function back() {
    if (dirtyRef.current) setConfirm(true);
    else onClose();
  }
  useEffect(() => {
    life.current = true;
    const token = epoch.current;
    Promise.resolve()
      .then(() => bridge().readProxy())
      .then((text) => {
        if (!life.current || token !== epoch.current) return;
        const v = parse(text);
        setSaved(v);
        setEnabled(v.enabled);
        setHost(v.host);
        setPort(String(v.port));
        setAvailable(true);
        setStatus('');
      })
      .catch(() => {
        if (life.current) setStatus('读取失败，请重新保存。');
      })
      .finally(() => {
        if (life.current) setBusy(false);
      });
    const state = AppState.addEventListener('change', (next) => {
      foreground.current = next === 'active';
      if (!foreground.current) {
        epoch.current++;
        abort.current?.abort();
        setBusy(false);
        setStatus('测试已暂停');
      } else {
        const resumed = ++epoch.current;
        setBusy(true);
        void Promise.resolve()
          .then(() => bridge().readProxy())
          .then((text) => {
            if (!life.current || resumed !== epoch.current) return;
            setSaved(parse(text));
            setAvailable(true);
            setStatus('请重新测试连接');
          })
          .catch(() => {
            if (life.current && resumed === epoch.current) {
              setAvailable(false);
              setStatus('状态未确认，请重新保存。');
            }
          })
          .finally(() => {
            if (life.current && resumed === epoch.current) setBusy(false);
          });
      }
    });
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => {
      life.current = false;
      epoch.current++;
      abort.current?.abort();
      state.remove();
      handler.remove();
    };
  }, []);
  async function save() {
    if (busy || !foreground.current) return;
    if (
      enabled &&
      (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535 || !host.trim())
    ) {
      setStatus('请填写代理地址，以及 1–65535 的端口。');
      return;
    }
    setBusy(true);
    setConfirm(false);
    const token = ++epoch.current;
    try {
      const v = parse(
        await bridge().writeProxy(
          enabled
            ? { enabled, host: host.trim(), port: Number(port) }
            : { ...(available ? saved : fresh), enabled: false },
        ),
      );
      if (!life.current || token !== epoch.current) return;
      setSaved(v);
      setEnabled(v.enabled);
      setHost(v.host);
      setPort(String(v.port));
      setAvailable(true);
      setStatus('已保存');
    } catch (error) {
      if (life.current && token === epoch.current) {
        const configError = (error as { code?: string })?.code === 'PROXY_CONFIG';
        if (!configError) setAvailable(false);
        setStatus(
          configError ? '地址格式有误，仅填写主机地址。' : '保存失败，网络状态未确认，请重试。',
        );
      }
    } finally {
      if (life.current && token === epoch.current) setBusy(false);
    }
  }
  async function test() {
    if (busy || dirty || !available || !foreground.current) return;
    let target: URL;
    try {
      target = new URL(url.trim());
      if (
        target.username ||
        target.password ||
        target.search ||
        target.hash ||
        (target.protocol !== 'https:' &&
          !(
            target.protocol === 'http:' &&
            ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
          ))
      )
        throw new Error();
    } catch {
      setStatus('测试地址请使用无凭证、无查询参数的 HTTPS 地址；回环地址可用 HTTP。');
      return;
    }
    setBusy(true);
    const token = ++epoch.current,
      controller = new AbortController();
    abort.current = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    setStatus('连接中…');
    try {
      const nativeStatus = await bridge().testProxy(target.toString());
      if (!life.current || token !== epoch.current || controller.signal.aborted) return;
      const response = await fetch(target.toString(), {
        method: 'HEAD',
        redirect: 'error',
        signal: controller.signal,
      });
      if (!life.current || token !== epoch.current || controller.signal.aborted) return;
      if (nativeStatus < 200 || nativeStatus >= 300 || !response.ok) {
        setStatus(
          nativeStatus === 407 || response.status === 407
            ? '代理需要认证，暂不支持。'
            : `连接异常（HTTP ${nativeStatus} / ${response.status}）`,
        );
        return;
      }
      setStatus('连接正常');
    } catch {
      if (life.current && token === epoch.current)
        setStatus(saved.enabled ? '代理连接失败，请检查地址和端口。' : '连接失败，请检查网络。');
    } finally {
      clearTimeout(timeout);
      abort.current = null;
      if (life.current && token === epoch.current) setBusy(false);
    }
  }
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="返回钱包"
          onPress={back}
          style={styles.back}
        >
          <WalletIcon name="back" color={green} size={20} />
          <Text style={styles.green}>返回钱包</Text>
        </Pressable>
        <Text style={styles.title}>网络代理</Text>
        <Text style={styles.note}>Clash · HTTP</Text>
        <View style={styles.row}>
          <Text style={styles.label}>启用 HTTP 代理</Text>
          <Switch
            accessibilityLabel="启用 HTTP 代理"
            value={enabled}
            onValueChange={setEnabled}
            disabled={busy}
            trackColor={{ false: '#343D33', true: '#6C8E25' }}
            thumbColor={enabled ? green : '#ABB3A7'}
          />
        </View>
        <Text style={styles.label}>代理地址</Text>
        <TextInput
          accessibilityLabel="代理地址"
          value={host}
          onChangeText={setHost}
          editable={!busy && enabled}
          placeholder="127.0.0.1 或电脑局域网 IP"
          placeholderTextColor="#727E6C"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
        <Text style={styles.label}>端口</Text>
        <TextInput
          accessibilityLabel="代理端口"
          value={port}
          onChangeText={setPort}
          editable={!busy && enabled}
          keyboardType="number-pad"
          maxLength={5}
          style={styles.input}
        />
        <Text style={styles.effective}>
          当前：
          {available
            ? saved.enabled
              ? `HTTP 代理 · ${saved.host}:${saved.port}`
              : '直连'
            : '未确认'}
          {dirty ? '\n有未保存的修改' : ''}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="保存代理设置"
          disabled={busy}
          onPress={() => void save()}
          style={[styles.button, busy && styles.disabled]}
        >
          <Text style={styles.buttonText}>保存设置</Text>
        </Pressable>
        <Text style={styles.label}>连接测试地址</Text>
        <TextInput
          accessibilityLabel="代理测试地址"
          value={url}
          onChangeText={setUrl}
          editable={!busy}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="测试代理连接"
          disabled={busy || dirty || !available}
          onPress={() => void test()}
          style={[styles.secondary, (busy || dirty || !available) && styles.disabled]}
        >
          <Text style={styles.green}>测试连接</Text>
        </Pressable>
        <View accessibilityLiveRegion="polite">
          <Text style={styles.status}>{status}</Text>
          {busy && <ActivityIndicator color={green} />}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: helpOpen }}
          onPress={() => setHelpOpen(!helpOpen)}
          style={styles.back}
        >
          <Text style={styles.green}>连接帮助</Text>
          <WalletIcon name="right" color={green} size={17} />
        </Pressable>
        {helpOpen && (
          <Text style={styles.note}>
            手机 Clash 填 127.0.0.1；电脑 Clash 填电脑局域网 IP，并开启允许局域网访问。仅支持无认证
            HTTP 代理，作用于钱包 AI 和节点请求。代理连接失败会停止请求；测试不携带密钥或钱包信息。
          </Text>
        )}
        {confirm && (
          <View style={styles.confirm}>
            <Text style={styles.label}>有未保存的修改</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setConfirm(false)}
              style={styles.secondary}
            >
              <Text style={styles.green}>继续编辑</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.secondary}>
              <Text style={styles.label}>放弃更改并返回</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#040806' },
  content: { padding: 22, gap: 17, paddingBottom: 40 },
  back: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'flex-start',
  },
  title: { color: '#F4F5F2', fontSize: 30, fontWeight: '700' },
  label: { color: '#E4EBDD', fontSize: 16 },
  note: { color: '#A0AC98', fontSize: 13, lineHeight: 22 },
  green: { color: green, fontSize: 15 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  input: {
    borderWidth: 1,
    borderColor: '#46533E',
    borderRadius: 14,
    color: '#F4F5F2',
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#0E170E',
  },
  effective: { color: '#C7D3BA', fontSize: 13, lineHeight: 22 },
  button: {
    backgroundColor: green,
    borderRadius: 18,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: '#111A06', fontWeight: '700', fontSize: 16 },
  secondary: {
    borderWidth: 1,
    borderColor: '#536641',
    borderRadius: 18,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
  status: { color: '#C3CFB7', fontSize: 14, lineHeight: 23 },
  confirm: { gap: 14, borderWidth: 1, borderColor: '#536641', padding: 18, borderRadius: 18 },
});
