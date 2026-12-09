import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, View, KeyboardAvoidingView, useWindowDimensions } from 'react-native';
import { Text } from '@/components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEffect, useState, type ReactNode } from 'react';

import { Fonts } from '@/constants/fonts';

const AnimatedSafeAreaView = Animated.createAnimatedComponent(SafeAreaView);

type Props = {
  title: string;
  options?: readonly string[];
  selected?: string[];
  multiple?: boolean;
  onSelect?: (value: string) => void;
  onClose: () => void;
  children?: ReactNode;
};

export default function JobSelectionSheet({ title, options = [], selected = [], multiple, onSelect, onClose, children }: Props) {
  const [progress] = useState(() => new Animated.Value(0));
  const { height } = useWindowDimensions();

  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: 250, useNativeDriver: true }).start();
  }, [progress]);

  function close() {
    Animated.timing(progress, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => onClose());
  }

  return (
    <Modal transparent animationType="none" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: progress }]} />
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close selection" onPress={close} />
        <AnimatedSafeAreaView edges={['bottom', 'left', 'right']} style={[styles.sheet, {
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }],
        }]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            <Pressable accessibilityRole="button" onPress={close} style={styles.done}>
              <Text style={styles.doneLabel}>Done</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {children}
            {options.map((option) => {
              const checked = selected.includes(option);
              return (
                <Pressable
                  key={option}
                  accessibilityRole={multiple ? 'checkbox' : 'radio'}
                  accessibilityState={{ checked }}
                  onPress={() => onSelect?.(option)}
                  style={({ pressed }) => [styles.option, checked && styles.selected, pressed && styles.pressed]}>
                  <Text style={styles.optionLabel}>{option}</Text>
                  <Text aria-hidden style={styles.check}>{checked ? '✓' : ''}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </AnimatedSafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(0, 0, 0, 0.25)' },
  sheet: { width: '100%', maxWidth: 520, maxHeight: '80%', alignSelf: 'center', backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 24, paddingRight: 12, paddingTop: 12 },
  title: { flex: 1, fontSize: 20, fontFamily: Fonts.medium, color: '#171717' },
  done: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  doneLabel: { fontSize: 16, color: '#5E5EFD', fontFamily: Fonts.medium },
  content: { padding: 24, paddingTop: 12, gap: 8 },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#E5E5E5' },
  selected: { borderColor: '#5E5EFD', backgroundColor: '#F5F5FF' },
  optionLabel: { flex: 1, fontSize: 16, color: '#171717' },
  check: { width: 20, color: '#5E5EFD', fontSize: 18 },
  pressed: { opacity: 0.7 },
});
