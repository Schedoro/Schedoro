import { Fonts } from '@/constants/fonts';
 
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
 
import JobSelectionSheet from '@/components/job-selection-sheet';
 
import { Icon, icons } from '@/components/schedule/icons';
import { statusLabels } from '@/components/schedule/schedule-data';
import { Body, Screen, ScreenHeader } from '@/components/schedule/ui';
import { errorMessage, useJobs } from '@/context/jobs';
import { useMembers } from '@/context/members';
import { useTeams } from '@/context/teams';
import { type Appointment, formatDate, formatDuration, formatTime, useAppointmentApi } from '@/lib/appointment-api';
 
export default function AppointmentDetailsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getAppointment, deleteAppointment } = useAppointmentApi();
  const { jobs } = useJobs();
  const { members } = useMembers();
  const { selectedTeam } = useTeams();
  const canManage = selectedTeam?.myRole === 'owner' || selectedTeam?.myRole === 'manager'; // workers can only view
  const [appt, setAppt] = useState<Appointment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
 
  // reload whenever the screen comes into view, so changes made on Edit show up
  useFocusEffect(
    useCallback(() => {
      let stale = false;
      getAppointment(id).then(
        (a) => { if (!stale) setAppt(a); },
        (e) => { if (!stale) setError(errorMessage(e)); },
      );
      return () => { stale = true; };
    }, [getAppointment, id]),
  );
 
  async function confirmDelete() {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteAppointment(id);
      setConfirming(false);
      router.back(); // Schedule reloads when it comes back into view
    } catch (e) {
      setDeleteError(errorMessage(e));
      setDeleting(false);
    }
  }
 
  if (!appt) {
    return (
      <Screen>
        <ScreenHeader title="Appointment Details" />
        <Body>
          <Text style={error ? styles.error : styles.label}>{error ?? 'Loading…'}</Text>
        </Body>
      </Screen>
    );
  }
 
  const job = jobs.find((j) => j.id === appt.jobId);
  const names = members.filter((m) => appt.assigneeIds.includes(m.id)).map((m) => m.fullName || m.email);
 
  return (
    <Screen>
      <ScreenHeader title="Appointment Details" />
      <Body>
        <View style={{ gap: 12 }}>
          <Detail label="Job" value={job?.title ?? 'Unknown job'} />
          <Detail label="Location" value={job?.location || '-'} />
          <View style={styles.detail}>
            <Text style={styles.label}>Date & Time*</Text>
            <View style={{ gap: 2 }}>
              <Text style={styles.value}>{formatDate(appt.start)}</Text>
              <Text style={styles.time}>
                {formatTime(appt.start)} - {formatTime(appt.end)} ({formatDuration(appt.start, appt.end)})
              </Text>
            </View>
          </View>
          <Detail label={`Workers ( ${appt.assigneeIds.length} )`} value={names.join(', ') || appt.assigneeIds.join(', ')} />
          <Detail label="Notes" value={appt.notes || '-'} />
          <Detail label="Status" value={statusLabels[appt.status]} />
        </View>
 
        {canManage ? (
        <View style={styles.buttons}>
          <Pressable accessibilityRole="button" onPress={() => setConfirming(true)} style={[styles.button, styles.delete]}>
            <Icon xml={icons.trash} />
            <Text style={styles.deleteText}>Delete</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push({ pathname: '/schedule/edit', params: { id: appt.appointmentId } })}
            style={[styles.button, styles.edit]}>
            <Icon xml={icons.pencil} />
            <Text style={styles.editText}>Edit</Text>
          </Pressable>
        </View>
        ) : null}
      </Body>
 
      {confirming ? (
        <JobSelectionSheet title="Delete appointment?" onClose={() => { if (!deleting) setConfirming(false); }}>
          <Text style={styles.value}>
            Delete {job?.title ?? 'this appointment'} on {formatDate(appt.start)}? This can’t be undone.
          </Text>
          {deleteError ? <Text accessibilityRole="alert" style={styles.error}>{deleteError}</Text> : null}
          <View style={styles.buttons}>
            <Pressable accessibilityRole="button" disabled={deleting} onPress={() => setConfirming(false)} style={[styles.button, styles.cancel]}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: deleting, busy: deleting }}
              disabled={deleting}
              onPress={confirmDelete}
              style={[styles.button, styles.confirmDelete, deleting && { opacity: 0.7 }]}>
              {deleting ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
              <Text style={styles.editText}>{deleting ? 'Deleting…' : 'Delete'}</Text>
            </Pressable>
          </View>
        </JobSelectionSheet>
      ) : null}
    </Screen>
  );
}
 
function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}
 
const styles = StyleSheet.create({
  detail: { gap: 6 },
  error: { fontFamily: Fonts.regular, fontSize: 16, color: '#DD3636' },
  label: { fontFamily: Fonts.regular, fontSize: 16, lineHeight: 24, color: 'rgba(0,0,0,0.4)' },
  value: { fontFamily: Fonts.regular, fontSize: 16, lineHeight: 24, color: '#000000' },
  time: { fontFamily: Fonts.regular, fontSize: 14, lineHeight: 24, color: 'rgba(0,0,0,0.7)' },
  buttons: { flexDirection: 'row', gap: 4 },
  button: {
    flex: 1,
    height: 44,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  delete: { borderWidth: 2, borderColor: '#DD3636' },
  deleteText: { fontFamily: Fonts.regular, fontSize: 16, color: '#DD3636' },
  edit: { backgroundColor: '#171717' },
  cancel: { borderWidth: 1, borderColor: '#E5E5E5' },
  cancelText: { fontFamily: Fonts.regular, fontSize: 16, color: '#000000' },
  confirmDelete: { backgroundColor: '#DD3636' },
  editText: { fontFamily: Fonts.regular, fontSize: 16, color: '#FAFAFA' },
});
 