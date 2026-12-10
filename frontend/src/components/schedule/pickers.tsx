import { Pressable, StyleSheet, View } from 'react-native';

import { Checkbox } from '@/components/schedule/ui';
import { Text } from '@/components/typography';

// Pickers for Edit Appointment is the same as the ones in create.tsx.

// one job per appointment, so this looks like the app's other single-choice pickers

export function JobOption({ selected, title, subtitle, onPress }: { selected: boolean; title: string; subtitle: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && styles.pressed]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.pickTitle}>{title}</Text>
        {subtitle ? <Text style={styles.pickSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      <Text aria-hidden style={styles.check}>{selected ? '✓' : ''}</Text>
    </Pressable>
  );
}

export function PickRow({ checked, title, subtitle, onPress }: { checked: boolean; title: string; subtitle: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onPress} style={styles.pick}>
      <Checkbox checked={checked} />
      <View style={{ flex: 1 }}>
        <Text style={styles.pickTitle}>{title}</Text>
        <Text style={styles.pickSubtitle} numberOfLines={1}>{subtitle}</Text>
      </View>
    </Pressable>
  );
}
 
const styles = StyleSheet.create({
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  pickTitle: { fontSize: 16, color: '#000000' },
  pickSubtitle: { fontSize: 14, color: 'rgba(0,0,0,0.4)' },
  // same as the options in components/job-selection-sheet.tsx
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: '#E5E5E5' },
  optionSelected: { borderColor: '#5E5EFD', backgroundColor: '#F5F5FF' },
  check: { width: 20, color: '#5E5EFD', fontSize: 18 },
  pressed: { opacity: 0.7 },
});
