import React from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '@/components/Typography';

import { useThemeStyles } from '@/hooks/theme';
import { createGetStyles, makeDebugBorder } from '@/utils/styles';

// import FooterComponentForUpgrade from './FooterComponentForUpgrade';
import { useSafeSizes } from '@/hooks/useAppLayout';

import {
  createGlobalBottomSheetModal,
  removeGlobalBottomSheetModal,
} from '@/components/GlobalBottomSheetModal';
import { MODAL_NAMES } from '@/components/GlobalBottomSheetModal/types';

import AutoLockView from '@/components/AutoLockView';
import WebView from 'react-native-webview';
import { APP_UA_PARIALS } from '@/constant';
import { checkShouldStartLoadingWithRequestForTrustedContent } from '@/components/WebView/utils';

export function useShowUserAgreementLikeModal() {
  const openedModalIdRef = React.useRef<string>('');
  const viewTermsOfUse = React.useCallback(() => {
    openedModalIdRef.current = createGlobalBottomSheetModal({
      name: MODAL_NAMES.TIP_TERM_OF_USE,
      title: '',
      bottomSheetModalProps: {
        onDismiss: () => {
          removeGlobalBottomSheetModal(openedModalIdRef.current);
          openedModalIdRef.current = '';
        },
      },
    });
  }, []);

  const openedModal2IdRef = React.useRef<string>('');
  const viewPrivacyPolicy = React.useCallback(() => {
    openedModal2IdRef.current = createGlobalBottomSheetModal({
      name: MODAL_NAMES.TIP_PRIVACY_POLICY,
      title: '',
      bottomSheetModalProps: {
        onDismiss: () => {
          removeGlobalBottomSheetModal(openedModal2IdRef.current);
          openedModal2IdRef.current = '';
        },
      },
    });
  }, []);

  return {
    viewPrivacyPolicy,
    viewTermsOfUse,
  };
}

const HTML_INNER_STYLE = `
html, body {
  margin: 0;
}
ul { padding-left: 14px; }
ul li, ol li { padding-left: 0; }
.md-wrapper {
  padding-left: 20px;
  padding-right: 20px;
}
h1 { font-size: 18px; }
h2 { font-size: 14px; }
h3 { font-size: 14px; }
h4 { font-size: 14px; }
h5 { font-size: 13px; }
h6 { font-size: 12px; }
h1 + h2 {
  margin-top: 8px;
}
p {
  line-height: 18px;
}
`;

export function UserAgreementLikeModalInner({ uri }: { uri: string }) {
  const { styles } = useThemeStyles(getStyles);

  const { safeOffBottom } = useSafeSizes();

  if (!uri) {
    return (
      <AutoLockView
        as="BottomSheetView"
        style={[styles.container, { paddingBottom: safeOffBottom }]}>
        <ScrollView contentContainerStyle={{ padding: 24 }}>
          <Text style={styles.title}>superfast Wallet · 开发预览说明</Text>
          <Text
            style={[styles.subTitle, { textAlign: 'left', lineHeight: 24 }]}>
            本应用基于 Rabby Mobile
            二次开发，保留上游钱包界面和密钥管理流程；不是 Rabby
            官方发行版。当前为本地开发预览，正式发行条款与隐私政策尚未配置。
            {'\n\n'}
            应用统计、Matomo、Firebase Analytics、Sentry
            自动报告、官方自动更新已关闭。行情、资产、Swap 等原有功能仍使用
            Rabby/DeBank
            及其他第三方公共服务，服务会收到请求所必需的公开地址、网络与交易信息。DApp
            的网络访问由其网站控制。{'\n\n'}
            superfast 网络由你显式配置，余额与交易走自定义节点，SFAST 精度为 18
            位。链 ID
            核对不能替代对节点的信任与独立安全审计。请仅使用隔离开发网络与测试资金，并离线保存助记词。Google
            云备份、Trezor 应用身份和 WalletConnect
            项目配置需使用自有服务，未配置时不可用。
          </Text>
        </ScrollView>
      </AutoLockView>
    );
  }

  return (
    <AutoLockView
      as="BottomSheetView"
      style={[styles.container, { paddingBottom: safeOffBottom }]}>
      <View style={styles.topContainer}>
        {/* <View style={styles.titleArea}>
          <Text style={styles.title}>New Version</Text>
          <Text style={styles.subTitle}>{remoteVersion.version}</Text>
        </View> */}
        <View style={[styles.bodyScrollerContainer]}>
          <WebView
            style={styles.webviewInst}
            cacheEnabled
            startInLoadingState
            allowsFullscreenVideo={false}
            allowsInlineMediaPlayback={false}
            originWhitelist={['https://debank.com', 'https://rabby.io']}
            applicationNameForUserAgent={APP_UA_PARIALS.UA_FULL_NAME}
            javaScriptEnabled
            nestedScrollEnabled
            source={{ uri }}
            onShouldStartLoadWithRequest={nativeEvent => {
              // always allow first time loading
              if (!nativeEvent.canGoBack) return true;
              return checkShouldStartLoadingWithRequestForTrustedContent(
                nativeEvent,
              );
            }}
          />
        </View>
      </View>
      {/* <FooterComponentForUpgrade style={[styles.footerComponent]} /> */}
    </AutoLockView>
  );
}

export function TipPrivacyPolicyInner() {
  return <UserAgreementLikeModalInner uri="" />;
}

export function TipTermOfUseModalInner() {
  return <UserAgreementLikeModalInner uri="" />;
}

const getStyles = createGetStyles(colors => {
  return {
    container: {
      flexDirection: 'column',
      position: 'relative',
      height: '100%',
    },

    topContainer: {
      paddingTop: 8,
      height: '100%',
      flexShrink: 1,
    },

    titleArea: {
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      marginBottom: 12,
    },

    title: {
      color: colors['neutral-title1'],
      textAlign: 'center',
      fontSize: 24,
      fontWeight: '500',
    },

    subTitle: {
      color: colors['neutral-body'],
      textAlign: 'center',
      fontSize: 14,
      fontWeight: '400',
      marginTop: 12,
    },

    bodyScrollerContainer: {
      flexShrink: 2,
      height: '100%',
    },

    webviewInst: {
      width: '100%',
      height: '100%',
    },

    footerComponent: {
      height: 100,
      flexShrink: 0,
    },
  };
});
