import { Pressable, StyleSheet } from 'react-native';

import { Icon, icons } from '@/components/schedule/icons';

export default function BackButton({ onPress, label = 'Back' }: { onPress: () => void; label?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={styles.button}>
      <Icon xml={icons.arrowLeft} width={40} height={38} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { position: 'absolute', left: 12, top: -4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
});
