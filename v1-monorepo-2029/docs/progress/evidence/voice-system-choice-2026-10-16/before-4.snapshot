import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  BackHandler,
  NativeModules,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { agentColors as c } from './agentTheme';
import { WalletIcon } from './WalletIcon';
import { Button } from './Button';

type Settings = { source: 'chat' | 'custom'; endpoint: string; model: string; hasKey: boolean };
interface Port {
  readSettings(): Promise<string>;
  writeSettings(json: string): Promise<void>;
}
function port(): Port {
  const p = NativeModules.SuperfastWalletSpeech as Port | undefined;
  if (!p?.readSettings || !p.writeSettings) throw Error();
  return p;
}
export function VoiceSettings({ onClose }: { onClose(): void }) {
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);
  const [config, setConfig] = useState<Settings>({
    source: 'chat',
    endpoint: '',
    model: 'gpt-4o-mini-transcribe',
    hasKey: false,
  });
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let live = true;
    void Promise.resolve()
      .then(() => port().readSettings())
      .then((s) => {
        if (live) {
          setConfig(JSON.parse(s) as Settings);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (live) setMessage('读取语音设置失败');
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, []);
  async function save() {
    setBusy(true);
    setMessage('');
    try {
      await port().writeSettings(
        JSON.stringify({
          source: config.source,
          endpoint: config.source === 'chat' ? '' : config.endpoint,
          apiKey: config.source === 'chat' ? '' : key,
          model: config.model,
        }),
      );
      setKey('');
      onClose();
    } catch {
      setMessage('保存失败，请检查服务地址、密钥和转写模型');
    } finally {
      setBusy(false);
    }
  }
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          disabled={busy}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="返回"
          style={styles.back}
        >
          <WalletIcon name="back" />
        </Pressable>
        <Text style={styles.title}>语音服务</Text>
      </View>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          {(['chat', 'custom'] as const).map((source) => (
            <Pressable
              key={source}
              disabled={busy}
              accessibilityRole="radio"
              accessibilityState={{ checked: config.source === source }}
              onPress={() => {
                setConfig({ ...config, source });
                setKey('');
              }}
              style={[styles.choice, config.source === source && styles.selected]}
            >
              <WalletIcon
                name="microphone"
                color={config.source === source ? c.accent : c.secondaryText}
              />
              <Text style={styles.label}>
                {source === 'chat' ? '使用 OpenAI 聊天配置' : '独立转写 API'}
              </Text>
            </Pressable>
          ))}
          {config.source === 'custom' && (
            <>
              <Text style={styles.label}>服务地址</Text>
              <TextInput
                accessibilityLabel="语音 API 地址"
                value={config.endpoint}
                onChangeText={(endpoint) => setConfig({ ...config, endpoint })}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
                placeholder="https://api.openai.com"
                placeholderTextColor={c.secondaryText}
                style={styles.input}
              />
              <Text style={styles.label}>API Key</Text>
              <TextInput
                accessibilityLabel="语音 API Key"
                value={key}
                onChangeText={setKey}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
                placeholder={config.hasKey ? '留空保留同地址的已存密钥' : '输入语音服务密钥'}
                placeholderTextColor={c.secondaryText}
                style={styles.input}
              />
            </>
          )}
          <Text style={styles.label}>转写模型</Text>
          <TextInput
            accessibilityLabel="转写模型"
            value={config.model}
            onChangeText={(model) => setConfig({ ...config, model })}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            style={styles.input}
          />
          <Text style={styles.note}>
            松开后上传本次录音，转为草稿。需兼容 audio/transcriptions 接口。
          </Text>
          {!!message && (
            <Text accessibilityLiveRegion="polite" style={styles.note}>
              {message}
            </Text>
          )}
          <Button
            appearance="agent"
            label={busy ? '请稍候…' : '保存'}
            disabled={busy || !loaded}
            onPress={() => {
              void save();
            }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.background },
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  back: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { color: c.text, fontSize: 22, fontWeight: '700' },
  body: { gap: 14, padding: 20, paddingBottom: 40 },
  choice: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  selected: { borderColor: c.accent },
  label: { color: c.text, fontSize: 16 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: c.border,
    color: c.text,
    backgroundColor: c.surface,
    borderRadius: 12,
    padding: 12,
  },
  note: { color: c.secondaryText, fontSize: 12, lineHeight: 18 },
});
