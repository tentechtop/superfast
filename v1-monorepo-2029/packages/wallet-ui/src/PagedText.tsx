import { useEffect, useMemo, useState } from 'react';
import { Text, View, type StyleProp, type TextStyle } from 'react-native';
import { Button } from './Button';
import { agentColors, type WalletAppearance } from './agentTheme';
import { colors } from './theme';
import { textPages } from './textPages';

/** Every segment remains available; a page is a rendering unit, never a result cap. */
export function PagedText({
  text,
  style,
  appearance = 'studio',
}: {
  text: string;
  style?: StyleProp<TextStyle>;
  appearance?: WalletAppearance;
}) {
  const pages = useMemo(() => textPages(text), [text]);
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [text]);
  const selected = Math.min(page, pages.length - 1);
  return (
    <View style={{ gap: 10 }}>
      <Text selectable style={style}>
        {pages[selected]}
      </Text>
      {pages.length > 1 && (
        <View style={{ gap: 8 }}>
          <Text
            style={{
              color: appearance === 'agent' ? agentColors.secondaryText : colors.secondaryText,
            }}
          >
            第 {selected + 1} / {pages.length} 段
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button
              appearance={appearance}
              secondary
              label="上一段"
              disabled={selected === 0}
              onPress={() => setPage(selected - 1)}
            />
            <Button
              appearance={appearance}
              secondary
              label="下一段"
              disabled={selected === pages.length - 1}
              onPress={() => setPage(selected + 1)}
            />
          </View>
        </View>
      )}
    </View>
  );
}
