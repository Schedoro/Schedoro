import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Animated, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';

import { availabilitySummary, type WorkHours, weekdays } from '@/context/members';

import { Fonts } from '@/constants/fonts';
import { useDialogAnimation } from '@/hooks/use-dialog-animation';

const dayNames: Record<string, string> = {
  Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday',
};

// every half hour from 5 a.m. to 11:30 p.m., stored as 24-hour "HH:MM" like the backend
const times = Array.from({ length: 38 }, (_, i) => {
  const minutes = 5 * 60 + i * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
});

// "17:30" -> "5:30 p.m.", short drops ":00" ("17:00" -> "5 p.m.") like the end times in the Figma modal
export function formatTime(time: string, short = false) {
  const [h, m] = time.split(':').map(Number);
  const minutes = short && m === 0 ? '' : `:${String(m).padStart(2, '0')}`;
  return `${h % 12 || 12}${minutes} ${h < 12 ? 'a.m.' : 'p.m.'}`;
}

// "Monday: 9:00 a.m. - 5 p.m."
export function describeWindow(w: WorkHours) {
  return `${dayNames[w.day]}: ${formatTime(w.start)} - ${formatTime(w.end, true)}`;
}

const order = (w: WorkHours) => `${weekdays.indexOf(w.day)}-${w.start}`;
export const sortWindows = (windows: WorkHours[]) => [...windows].sort((a, b) => order(a).localeCompare(order(b)));

type FieldProps = {
  windows: WorkHours[];
  readOnly?: boolean;
  disabled?: boolean;
  // line under the modal title
  description?: string;
  // resolves to an error message to show in the editor, or null when it saved
  onSave: (windows: WorkHours[]) => Promise<string | null>;
};

// the one-line availability field from the member screen design, opens the editor below
export function AvailabilityField({ windows, readOnly, disabled, description, onSave }: FieldProps) {
  const [open, setOpen] = useState(false);
  const summary = availabilitySummary(windows);
  const label = sortWindows(windows).map(describeWindow).join(', ') || 'Not set';

  if (readOnly) {
    return <Text accessibilityLabel={`Availability: ${label}`} style={[styles.fieldValue, !summary && styles.placeholder]}>{summary || 'Not set'}</Text>;
  }

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit availability: ${label}`} accessibilityState={{ disabled }} disabled={disabled} onPress={() => setOpen(true)} style={({ pressed }) => [styles.fieldRow, pressed && styles.pressed]}>
        <Text numberOfLines={1} style={[styles.fieldValue, !summary && styles.placeholder]}>{summary || 'Add availability'}</Text>
        <Image source={require('@/assets/images/tabIcons/DotsThreeIcon.svg')} tintColor="#000000" style={styles.dots} />
      </Pressable>
      {open && <AvailabilityEditor initial={windows} description={description} onSave={onSave} onClose={() => setOpen(false)} />}
    </>
  );
}

// thin line icons like the Phosphor minus/plus in Figma
function MinusIcon({ color = '#000000' }: { color?: string }) {
  return <View aria-hidden style={[styles.iconLine, { backgroundColor: color }]} />;
}

function PlusIcon({ color = '#000000' }: { color?: string }) {
  return (
    <View aria-hidden style={styles.icon}>
      <View style={[styles.iconLine, { backgroundColor: color }]} />
      <View style={[styles.iconLine, styles.iconLineVertical, { backgroundColor: color }]} />
    </View>
  );
}

type Range = { start: string; end: string };
// the edit view's state: each picked day with its own hours (a day can have more than one range)
type Draft = Record<string, Range[]>;

const toDraft = (windows: WorkHours[]): Draft => {
  const draft: Draft = {};
  for (const w of sortWindows(windows)) (draft[w.day] ??= []).push({ start: w.start, end: w.end });
  return draft;
};

const fromDraft = (draft: Draft): WorkHours[] =>
  sortWindows(weekdays.flatMap((day) => (draft[day] ?? []).map((r) => ({ day, ...r }))));

// returns a message for the first day with a backwards or overlapping range
function draftError(draft: Draft) {
  for (const day of weekdays) {
    const ranges = [...(draft[day] ?? [])].sort((a, b) => a.start.localeCompare(b.start));
    if (ranges.some((r) => r.start >= r.end)) return `On ${dayNames[day]}, the end time has to be after the start time.`;
    if (ranges.some((r, i) => i > 0 && r.start < ranges[i - 1].end)) return `The times on ${dayNames[day]} overlap.`;
  }
  return '';
}

function step(time: string, by: number) {
  return times[times.indexOf(time) + by] ?? time;
}

function TimeStepper({ label, value, onChange }: { label: string; value: string; onChange: (time: string) => void }) {
  return (
    <View style={styles.stepperRow}>
      <Text style={styles.formLabel}>{label}</Text>
      <View style={styles.stepper}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label} 30 minutes earlier`} disabled={value === times[0]} onPress={() => onChange(step(value, -1))} style={styles.stepButton}>
          <MinusIcon />
        </Pressable>
        <Text accessibilityLiveRegion="polite" style={styles.stepValue}>{formatTime(value)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label} 30 minutes later`} disabled={value === times[times.length - 1]} onPress={() => onChange(step(value, 1))} style={styles.stepButton}>
          <PlusIcon />
        </Pressable>
      </View>
    </View>
  );
}

// pick days, each with its own hours. starts from the current windows, so editing shows what's already there
function DraftEditor({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  // a newly picked day copies the last picked day's hours, so setting the same hours everywhere is quick
  const lastRanges = () => [...weekdays].reverse().map((d) => draft[d]).find((r) => r?.length);

  function toggleDay(day: string) {
    const next = { ...draft };
    if (next[day]?.length) delete next[day];
    else next[day] = (lastRanges() ?? [{ start: '09:00', end: '17:00' }]).map((r) => ({ ...r }));
    onChange(next);
  }

  function setRange(day: string, index: number, range: Range) {
    onChange({ ...draft, [day]: draft[day].map((r, i) => (i === index ? range : r)) });
  }

  function addRange(day: string) {
    const last = draft[day][draft[day].length - 1];
    const start = last.end < times[times.length - 2] ? step(last.end, 1) : last.end;
    onChange({ ...draft, [day]: [...draft[day], { start, end: step(start, 2) }] });
  }

  function removeRange(day: string, index: number) {
    onChange({ ...draft, [day]: draft[day].filter((_, i) => i !== index) });
  }

  return (
    <View style={styles.days}>
      {weekdays.map((day) => {
        const ranges = draft[day] ?? [];
        const on = ranges.length > 0;
        return (
          <View key={day} style={[styles.dayBlock, on && styles.dayBlockOn]}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => toggleDay(day)} style={styles.dayToggle}>
              <View style={[styles.checkbox, on && styles.checkboxOn]}>{on && <View style={styles.checkmark} />}</View>
              <Text style={[styles.dayName, on && styles.dayNameOn]}>{dayNames[day]}</Text>
            </Pressable>
            {ranges.map((range, i) => (
              <View key={i} style={styles.range}>
                {ranges.length > 1 && (
                  <View style={styles.rangeHeader}>
                    <Text style={styles.formLabel}>Time {i + 1}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${dayNames[day]} time ${i + 1}`} onPress={() => removeRange(day, i)} hitSlop={10}>
                      <Text style={styles.link}>Remove</Text>
                    </Pressable>
                  </View>
                )}
                <TimeStepper label="From" value={range.start} onChange={(start) => setRange(day, i, { ...range, start })} />
                <TimeStepper label="To" value={range.end} onChange={(end) => setRange(day, i, { ...range, end })} />
              </View>
            ))}
            {on && (
              <Pressable accessibilityRole="button" accessibilityLabel={`Add another time on ${dayNames[day]}`} onPress={() => addRange(day)} hitSlop={6}>
                <Text style={styles.link}>+ Add another time</Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </View>
  );
}

function AvailabilityEditor({ initial, description = 'Fill out your availability windows', onSave, onClose }: {
  initial: WorkHours[]; description?: string; onSave: FieldProps['onSave']; onClose: () => void;
}) {
  const [windows, setWindows] = useState(() => sortWindows(initial));
  // null shows the list, a draft shows the day-by-day editor
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftMessage, setDraftMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(true);
  const dialog = useDialogAnimation(open, onClose);
  const changed = JSON.stringify(windows) !== JSON.stringify(sortWindows(initial));

  function close() {
    if (!saving) setOpen(false);
  }

  function remove(target: WorkHours) {
    setWindows((current) => current.filter((w) => w !== target));
    setError('');
  }

  function applyDraft() {
    if (!draft) return;
    const message = draftError(draft);
    if (message) return setDraftMessage(message);
    setWindows(fromDraft(draft));
    setDraft(null);
    setDraftMessage('');
    setError('');
  }

  async function save() {
    if (!changed || saving) return;
    setSaving(true);
    setError('');
    const message = await onSave(windows);
    setSaving(false);
    if (message) setError(message);
    else setOpen(false);
  }

  return (
    <Modal transparent animationType="none" onRequestClose={close}>
      <View style={styles.overlay}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, dialog.backdropStyle]} />
        <Pressable accessibilityRole="button" accessibilityLabel="Close availability" onPress={close} style={StyleSheet.absoluteFill} />
        <SafeAreaView style={styles.safeArea}>
          <Animated.View style={[styles.dialog, dialog.dialogStyle]}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>Availability</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close availability" onPress={close} hitSlop={13} style={styles.closeButton}>
                <View aria-hidden style={styles.closeIcon}>
                  <View style={[styles.closeStroke, styles.closeForward]} />
                  <View style={[styles.closeStroke, styles.closeBackward]} />
                </View>
              </Pressable>
            </View>
            <Text style={styles.description}>{draft ? 'Pick your days and set the hours for each one' : description}</Text>

            <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
              {draft ? (
                <DraftEditor draft={draft} onChange={(next) => { setDraft(next); setDraftMessage(''); }} />
              ) : (
                <>
                  {windows.map((w) => (
                    <View key={`${w.day}-${w.start}`} style={styles.row}>
                      <Text style={styles.rowText}>
                        <Text style={styles.rowDay}>{dayNames[w.day]}:</Text> {formatTime(w.start)} - {formatTime(w.end, true)}
                      </Text>
                      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${describeWindow(w)}`} disabled={saving} onPress={() => remove(w)} hitSlop={12} style={styles.rowIcon}>
                        <MinusIcon />
                      </Pressable>
                    </View>
                  ))}
                  {/* opens the editor with what's already set, so it says Edit once there's something to edit */}
                  <Pressable accessibilityRole="button" disabled={saving} onPress={() => setDraft(toDraft(windows))} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                    <Text style={[styles.rowText, styles.placeholder]}>{windows.length ? 'Edit availability' : 'Add availability'}</Text>
                    <View style={styles.rowIcon}>
                      {windows.length
                        ? <Image source={require('@/assets/images/PencilIcon.svg')} tintColor="#999999" style={styles.pencil} />
                        : <PlusIcon color="#999999" />}
                    </View>
                  </Pressable>
                </>
              )}
            </ScrollView>

            {draftMessage ? <Text accessibilityRole="alert" style={styles.error}>{draftMessage}</Text> : null}
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {draft ? (
              <View style={styles.footer}>
                <Pressable accessibilityRole="button" onPress={() => { setDraft(null); setDraftMessage(''); }} style={({ pressed }) => [styles.button, styles.outlined, pressed && styles.pressed]}>
                  <Text style={styles.buttonLabel}>Back</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={applyDraft} style={({ pressed }) => [styles.button, styles.dark, pressed && styles.pressed]}>
                  <Text style={[styles.buttonLabel, styles.lightLabel]}>Done</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.footer}>
                <Pressable accessibilityRole="button" disabled={saving} onPress={close} style={({ pressed }) => [styles.button, styles.outlined, pressed && styles.pressed]}>
                  <Text style={styles.buttonLabel}>Cancel</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !changed || saving, busy: saving }}
                  disabled={!changed || saving}
                  onPress={save}
                  style={({ pressed }) => [styles.button, changed ? styles.dark : styles.disabled, pressed && styles.pressed]}>
                  {saving && <ActivityIndicator size="small" color="#FAFAFA" />}
                  <Text style={[styles.buttonLabel, styles.lightLabel]}>{saving ? 'Saving…' : 'Save'}</Text>
                </Pressable>
              </View>
            )}
          </Animated.View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

// sizes and colours from the "Availability" modal in Figma (232:368)
const styles = StyleSheet.create({
  fieldRow: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#E5E5E5', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  fieldValue: { flex: 1, fontSize: 16, lineHeight: 22, color: '#000000', letterSpacing: -0.3 },
  placeholder: { color: '#999999' },
  dots: { width: 18, height: 18 },
  overlay: { flex: 1 },
  backdrop: { backgroundColor: 'rgba(0, 0, 0, 0.25)' },
  safeArea: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 340, maxHeight: '90%', borderRadius: 8, borderWidth: 1, borderColor: '#E5E5E5', backgroundColor: '#FFFFFF', padding: 24 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontSize: 20, lineHeight: 24, fontFamily: Fonts.bold, letterSpacing: -0.4, color: '#0A0A0A' },
  closeButton: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  closeIcon: { width: 14, height: 14, justifyContent: 'center', alignItems: 'center' },
  closeStroke: { position: 'absolute', width: 14, height: 2, borderRadius: 1, backgroundColor: '#000000' },
  closeForward: { transform: [{ rotate: '45deg' }] },
  closeBackward: { transform: [{ rotate: '-45deg' }] },
  description: { fontSize: 16, lineHeight: 20, color: '#999999', letterSpacing: -0.3, marginTop: 4, marginBottom: 12 },
  list: { flexGrow: 0 },
  listContent: { gap: 6 },
  row: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#E5E5E5', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  rowText: { flex: 1, fontSize: 15, lineHeight: 20, color: '#000000', letterSpacing: -0.3 },
  rowDay: { fontFamily: Fonts.bold },
  rowIcon: { width: 14, height: 14, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 14, height: 14, alignItems: 'center', justifyContent: 'center' },
  iconLine: { position: 'absolute', width: 14, height: 1.5, borderRadius: 1 },
  iconLineVertical: { transform: [{ rotate: '90deg' }] },
  formLabel: { fontSize: 14, lineHeight: 20, color: '#505050' },
  days: { gap: 6 },
  dayBlock: { gap: 8, borderWidth: 1, borderColor: '#E5E5E5', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
  dayBlockOn: { borderColor: '#5E5EFD' },
  dayToggle: { minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkbox: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: '#999999', alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { borderColor: '#5E5EFD', backgroundColor: '#5E5EFD' },
  checkmark: { width: 9, height: 5, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: '#FFFFFF', transform: [{ rotate: '-45deg' }], marginTop: -2 },
  dayName: { fontSize: 15, lineHeight: 20, color: '#505050' },
  dayNameOn: { color: '#000000', fontFamily: Fonts.bold },
  range: { gap: 6 },
  rangeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { fontSize: 14, lineHeight: 20, color: '#5E5EFD' },
  pencil: { width: 14, height: 14 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepButton: { width: 36, height: 36, borderRadius: 8, borderWidth: 1, borderColor: '#E5E5E5', alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: 84, textAlign: 'center', fontSize: 15, color: '#000000' },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 24 },
  button: { minHeight: 44, borderRadius: 8, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  outlined: { borderWidth: 1, borderColor: '#E5E5E5', backgroundColor: '#FFFFFF' },
  dark: { backgroundColor: '#171717' },
  disabled: { backgroundColor: '#A3A3A3' },
  buttonLabel: { fontSize: 16, lineHeight: 20, color: '#0A0A0A' },
  lightLabel: { color: '#FAFAFA' },
  error: { fontSize: 13, lineHeight: 18, color: '#C93838', marginTop: 8 },
  pressed: { opacity: 0.7 },
});
