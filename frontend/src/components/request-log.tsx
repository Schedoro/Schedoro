import { useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { Text } from '@/components/typography';

import { recentLogs } from '@/lib/api';

// "Show details" under an error: the last requests the app made, for when dev tools won't open.
// Share sends them anywhere (notes, messages) so they can be copied off the phone
export default function RequestLog() {
  const [lines, setLines] = useState<string[] | null>(null);

  if (!lines) {
    return (
      <Pressable accessibilityRole="button" onPress={() => setLines(recentLogs())} hitSlop={8}>
        <Text style={styles.link}>Show details</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.box}>
      <Text selectable style={styles.lines}>{lines.length ? lines.join('\n') : 'No requests logged yet.'}</Text>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={() => setLines(recentLogs())} hitSlop={8}>
          <Text style={styles.link}>Refresh</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => { void Share.share({ message: lines.join('\n') }); }} hitSlop={8}>
          <Text style={styles.link}>Share</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setLines(null)} hitSlop={8}>
          <Text style={styles.link}>Hide</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 14, lineHeight: 20, color: '#505050', textDecorationLine: 'underline' },
  box: { gap: 8 },
  lines: { fontSize: 12, lineHeight: 17, color: '#333333', fontFamily: Platform.select({ ios: 'Courier', default: 'monospace' }) },
  actions: { flexDirection: 'row', gap: 16 },
});
