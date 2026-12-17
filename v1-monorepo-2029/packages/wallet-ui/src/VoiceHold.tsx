import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { createHoldToTalk, type SpeechPhase, type SpeechPort } from './holdToTalk';
import { requirePublicData } from './agentWork';

type NativeSpeech = {
  available(): Promise<boolean>;
  start(id: number): Promise<string>;
  stop(id: number): void;
  cancel(id: number): void;
};
function native(): NativeSpeech {
  const port = NativeModules.SuperfastWalletSpeech as NativeSpeech | undefined;
  if (
    Platform.OS !== 'android' ||
    !port ||
    typeof port.available !== 'function' ||
    typeof port.start !== 'function' ||
    typeof port.stop !== 'function' ||
    typeof port.cancel !== 'function'
  ) {
    throw { code: 'UNAVAILABLE' };
  }
  return port;
}
const port: SpeechPort = {
  available: () => native().available(),
  async permission() {
    const permission = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
    if (await PermissionsAndroid.check(permission)) return 'granted';
    const result = await PermissionsAndroid.request(permission);
    // Opening a system permission dialog ends the initiating gesture.
    return result === PermissionsAndroid.RESULTS.GRANTED ? 'newly_granted' : 'denied';
  },
  start: (id) => native().start(id),
  stop: (id) => native().stop(id),
  cancel: (id) => native().cancel(id),
};
const errors: Record<string, string> = {
  CONFIG: '请先保存 OpenAI 聊天配置',
  VOICE_CONFIG: '请配置语音转写服务',
  PRESS_AGAIN: '已允许麦克风，请重新按住说话',
  PERMISSION: '请允许麦克风权限',
  TOO_SHORT: '按住久一点再说话',
  NO_SPEECH: '没有听清，请重试',
  NETWORK: '语音服务连接失败',
  TIMEOUT: '语音识别超时，请重试',
  UNAVAILABLE: '语音暂不可用',
  RECORDING: '录音未完成，请重试',
  RESPONSE: '服务未返回完整文字',
  SECRET: '转写包含秘密信息，已拒绝显示',
  MEMORY: '内存不足，未取得完整结果',
  BUSY: '语音正在处理中',
};

export function VoiceHold({
  active,
  onResult,
  onSettings,
}: {
  active: boolean;
  onResult(text: string): void;
  onSettings(): void;
}) {
  const [phase, setPhase] = useState<SpeechPhase>('idle');
  const [message, setMessage] = useState('');
  const [sliding, setSliding] = useState(false);
  const startY = useRef(0);
  const cancelledGesture = useRef(false);
  const live = useRef(true);
  const activeRef = useRef(active);
  activeRef.current = active;
  const resultRef = useRef(onResult);
  resultRef.current = onResult;
  const controller = useRef<ReturnType<typeof createHoldToTalk> | null>(null);
  if (controller.current === null)
    controller.current = createHoldToTalk(port, {
      phase: (value) => {
        if (live.current) setPhase(value);
      },
      result: (text) => {
        if (live.current && activeRef.current) {
          try {
            requirePublicData(text);
          } catch {
            setMessage(errors.SECRET!);
            return;
          }
          resultRef.current(text);
        }
      },
      error: (code) => {
        if (live.current)
          setMessage(
            code === 'CANCELLED'
              ? ''
              : /^HTTP_[1-5][0-9]{2}$/.test(code)
                ? `语音服务拒绝请求（${code.replace('_', ' ')}）`
                : (errors[code] ?? errors.UNAVAILABLE!),
          );
      },
    });
  useEffect(() => {
    live.current = true;
    const state = AppState.addEventListener('change', (next) => {
      if (next !== 'active') controller.current?.cancel();
    });
    const blur =
      Platform.OS === 'android'
        ? AppState.addEventListener('blur', () => controller.current?.cancel())
        : undefined;
    return () => {
      live.current = false;
      controller.current?.cancel();
      state.remove();
      blur?.remove();
    };
  }, []);
  useEffect(() => {
    if (!active) controller.current?.cancel();
  }, [active]);
  const label =
    phase === 'finishing'
      ? '正在转文字…'
      : phase === 'preparing'
        ? '正在准备…'
        : phase === 'holding'
          ? sliding
            ? '松开取消'
            : '松开转文字，上滑取消'
          : '按住说话';
  return (
    <View style={styles.fill}>
      <View
        testID="agent-voice-hold"
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="按住说话，松开转成草稿；向上滑动取消"
        accessibilityState={{ disabled: !active || phase === 'finishing' }}
        onStartShouldSetResponder={() => active && phase !== 'finishing'}
        onResponderGrant={(event) => {
          cancelledGesture.current = false;
          startY.current = event.nativeEvent.pageY;
          setSliding(false);
          setMessage('');
          void controller.current?.press();
        }}
        onResponderMove={(event) => {
          if (event.nativeEvent.pageY < startY.current - 60) {
            cancelledGesture.current = true;
            setSliding(true);
            controller.current?.cancel();
          }
        }}
        onResponderRelease={() => {
          if (!cancelledGesture.current) controller.current?.release();
          setSliding(false);
        }}
        onResponderTerminate={() => {
          cancelledGesture.current = true;
          setSliding(false);
          controller.current?.cancel();
        }}
        onResponderTerminationRequest={() => true}
        style={[styles.hold, phase === 'holding' && styles.holding]}
      >
        <Text style={styles.label}>{sliding ? '已取消' : label}</Text>
      </View>
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {message}
        </Text>
      )}
      {phase === 'finishing' && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="取消转写"
          onPress={() => controller.current?.cancel()}
          style={styles.action}
        >
          <Text style={styles.error}>取消转写</Text>
        </Pressable>
      )}
      {!!message && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="语音服务设置"
          onPress={onSettings}
          style={styles.action}
        >
          <Text style={styles.error}>语音服务设置</Text>
        </Pressable>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  fill: { flex: 1 },
  action: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  hold: {
    minHeight: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#48553E',
    backgroundColor: '#171F13',
  },
  holding: { borderColor: '#C7FF33', backgroundColor: '#253411' },
  label: { color: '#F4F5F2', fontSize: 16, padding: 7, textAlign: 'center' },
  error: { color: '#C6CDBF', fontSize: 12, lineHeight: 18, marginTop: 6 },
});
