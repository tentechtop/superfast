/* Superfast Agent uses the wallet graphite, lime and ice-blue palette. */
/* eslint-disable @metamask/design-tokens/color-no-hex, react-native/no-color-literals */
import { StyleSheet } from 'react-native';

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  headerButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 20, fontWeight: '700' },
  content: { padding: 20, paddingBottom: 24 },
  intro: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  introTitle: { fontSize: 24, fontWeight: '700', marginTop: 8 },
  introBody: { fontSize: 13, lineHeight: 19, marginTop: 8 },
  privacy: {
    alignSelf: 'flex-start',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 14,
  },
  privacyText: { fontSize: 11, fontWeight: '700' },
  messages: { marginTop: 18, gap: 10 },
  message: {
    maxWidth: '88%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
  },
  messageUser: { alignSelf: 'flex-end' },
  messageAssistant: { alignSelf: 'flex-start' },
  messageText: { fontSize: 14, lineHeight: 20 },
  messageTextUser: { color: '#0B1017' },
  messageTextAssistant: { color: '#F4F7F2' },
  messageMeta: { fontSize: 11, marginTop: 5 },
  suggestions: { marginTop: 18, gap: 8 },
  suggestion: {
    minHeight: 42,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 13,
    justifyContent: 'center',
  },
  suggestionText: { fontSize: 13, fontWeight: '600' },
  composer: {
    minHeight: 52,
    marginTop: 18,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 7,
  },
  input: { flex: 1, fontSize: 14, paddingVertical: 10 },
  send: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default styles;
