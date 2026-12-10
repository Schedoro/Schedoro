import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import JobSelectionSheet from '@/components/job-selection-sheet';
import { Text } from '@/components/typography';
import { Fonts } from '@/constants/fonts';
import { errorMessage } from '@/lib/api';
import { type Appointment, type AppointmentStatus, toDateString, useAppointmentApi } from '@/lib/appointment-api';
import { Icon, icons } from './icons';
import { PURPLE } from './ui';

export const statusColors: Record<AppointmentStatus, string> = {
  'In-Progress': '#028B97',
  Scheduled: PURPLE,
  Pending: '#E0A100',
  Completed: '#02971B',
  Cancelled: '#A3A3A3',
};
const statuses = Object.keys(statusColors) as AppointmentStatus[];
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function mainStatus(list: AppointmentStatus[]) {
  return statuses.reduce((best, s) =>
    list.filter((x) => x === s).length > list.filter((x) => x === best).length ? s : best,
  );
}

type Props = { selected: Date; onSelect: (day: Date) => void; onClose: () => void };

export function MonthPicker({ selected, onSelect, onClose }: Props) {
  const { getAppointments } = useAppointmentApi();
  const [month, setMonth] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [error, setError] = useState<string | null>(null);

  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const offset = (month.getDay() + 6) % 7;
  const cells = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const todayString = toDateString(new Date());
  const selectedString = toDateString(selected);


  useEffect(() => {
    let stale = false;
    getAppointments(toDateString(month), daysInMonth).then(
      (list) => { if (!stale) { setAppointments(list); setError(null); } },
      (e) => { if (!stale) setError(errorMessage(e)); },
    );
    return () => { stale = true; };
  }, [getAppointments, month, daysInMonth]);

  const byDay = new Map<string, AppointmentStatus[]>();
  for (const a of appointments) {
    const key = a.start.slice(0, 10);
    byDay.set(key, [...(byDay.get(key) ?? []), a.status]);
  }

  function changeMonth(step: number) {
    setAppointments([]);
    setMonth(new Date(month.getFullYear(), month.getMonth() + step, 1));
  }

  return (
    <JobSelectionSheet title="Pick a date" onClose={onClose}>
      <View style={styles.nav}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => changeMonth(-1)} style={styles.navButton}>
          <View style={{ transform: [{ rotate: '180deg' }] }}><Icon xml={icons.caret} size={14} /></View>
        </Pressable>
        <Text style={styles.navTitle}>
          {month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => changeMonth(1)} style={styles.navButton}>
          <Icon xml={icons.caret} size={14} />
        </Pressable>
      </View>

      <View style={styles.grid}>
        {weekdays.map((d) => (
          <View key={d} style={styles.cell}><Text style={styles.weekday}>{d}</Text></View>
        ))}
        {cells.map((day, i) => {
          if (day === null) return <View key={`blank-${i}`} style={styles.cell} />;
          const date = new Date(month.getFullYear(), month.getMonth(), day);
          const key = toDateString(date);
          const list = byDay.get(key) ?? [];
          const intensity = list.length ? Math.min(0.25 + list.length * 0.2, 1) : 0;
          const color = list.length ? statusColors[mainStatus(list)] : 'transparent';
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={`${date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}, ${list.length} appointments`}
              accessibilityState={{ selected: key === selectedString }}
              onPress={() => onSelect(date)}
              style={styles.cell}>
              <View style={[styles.day, key === selectedString && styles.selected]}>
                <View style={[StyleSheet.absoluteFill, styles.heat, { backgroundColor: color, opacity: intensity }]} />
                <Text style={[styles.dayNumber, intensity >= 0.65 && styles.lightText, key === todayString && styles.today]}>{day}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.legend}>
        {statuses.map((s) => (
          <View key={s} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: statusColors[s] }]} />
            <Text style={styles.legendLabel}>{s}</Text>
          </View>
        ))}
      </View>
    </JobSelectionSheet>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  navTitle: { fontSize: 18, fontFamily: Fonts.bold, color: '#000000' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3, alignItems: 'center', justifyContent: 'center' },
  weekday: { fontSize: 13, color: 'rgba(0,0,0,0.5)' },
  day: { width: '100%', height: '100%', borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  heat: { borderRadius: 8 },
  selected: { borderColor: '#000000' },
  dayNumber: { fontSize: 15, color: '#000000' },
  lightText: { color: '#FFFFFF' },
  today: { fontFamily: Fonts.bold, textDecorationLine: 'underline' },
  error: { color: '#DD3636', fontSize: 14, textAlign: 'center' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendLabel: { fontSize: 13, color: 'rgba(0,0,0,0.6)' },
});
