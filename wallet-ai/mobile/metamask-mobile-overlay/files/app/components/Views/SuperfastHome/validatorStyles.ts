/* Approved superfast palette. */
/* eslint-disable @metamask/design-tokens/color-no-hex, react-native/no-color-literals */
import { StyleSheet } from 'react-native';

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  back: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '180deg' }],
  },
  title: { fontSize: 20, fontWeight: '700', letterSpacing: -0.2 },
  list: { paddingHorizontal: 20 },
  summary: {
    borderRadius: 16,
    padding: 20,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#293544',
  },
  name: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  amount: {
    fontSize: 25,
    fontWeight: '700',
    marginTop: 16,
    fontVariant: ['tabular-nums'],
  },
  muted: { fontSize: 12, marginTop: 6 },
  action: {
    alignSelf: 'flex-start',
    marginTop: 16,
    borderRadius: 12,
    backgroundColor: '#c7f36b',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  actionText: { color: '#0b1017', fontSize: 13, fontWeight: '700' },
  heading: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  row: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#293544',
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  status: { fontSize: 12 },
  address: { fontSize: 12, marginTop: 9 },
  empty: { textAlign: 'center', fontSize: 13, paddingVertical: 24 },
});

export default styles;
