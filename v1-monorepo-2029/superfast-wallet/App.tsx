import 'react-native-url-polyfill/auto';
import { AgentWalletApp } from '@superfast/wallet-ui';
import logo from './assets/brand/wallet-icon-source.png';
import orbit from './assets/agent/agent-orbit.png';

export default function App() {
  return <AgentWalletApp logo={logo} orbit={orbit} />;
}
