import { Fonts } from '@/constants/fonts';

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import JobSelectionSheet from '@/components/job-selection-sheet';
import { icons } from '@/components/schedule/icons';
import { JobOption, PickRow } from '@/components/schedule/pickers';
import { statuses, statusLabels } from '@/components/schedule/schedule-data';
import { Body, Button, Field, InputBox, Screen, ScreenHeader, SelectBox } from '@/components/schedule/ui';
import { errorMessage, useJobs } from '@/context/jobs';
import { useMembers } from '@/context/members';
import { type Appointment, useAppointmentApi } from '@/lib/appointment-api';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Edit an Appointment: loads the real appointment, saves with PUT (and PATCH for a status change). */
export default function EditAppointmentScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getAppointment, updateAppointment, updateStatus } = useAppointmentApi();
  const { jobs } = useJobs();
  const { members } = useMembers();

  const [appt, setAppt] = useState<Appointment | null>(null);
  const [jobId, setJobId] = useState('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [workerIds, setWorkerIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<Appointment['status']>('Scheduled');
  const [sheet, setSheet] = useState<'job' | 'workers' | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    getAppointment(id).then(
      (a) => {
        if (stale) return;
        setAppt(a);
        // fill the form with what's saved now
        setJobId(a.jobId);
        setDate(a.start.slice(0, 10));
        setStartTime(a.start.slice(11, 16));
        setEndTime(a.end.slice(11, 16));
        setWorkerIds(a.assigneeIds);
        setNotes(a.notes ?? '');
        setStatus(a.status);
      },
      (e) => { if (!stale) setLoadError(errorMessage(e)); },
    );
    return () => { stale = true; };
  }, [getAppointment, id]);

  if (!appt) {
    return (
      <Screen>
        <ScreenHeader title="Edit Appointment" />
        <Body>
          <Text style={loadError ? styles.error : styles.loading}>{loadError ?? 'Loading…'}</Text>
        </Body>
      </Screen>
    );
  }

  const job = jobs.find((j) => j.id === jobId);
  const workerNames = members.filter((m) => workerIds.includes(m.id)).map((m) => m.fullName || m.email);

  const toggleWorker = (workerId: string) =>
    setWorkerIds((current) => (current.includes(workerId) ? current.filter((x) => x !== workerId) : [...current, workerId]));

  async function onSave() {
    if (!appt) return;
    if (!jobId) return setError('Select a job.');
    if (!DATE.test(date)) return setError('Enter the date as YYYY-MM-DD.');
    if (!TIME.test(startTime) || !TIME.test(endTime)) return setError('Enter times as HH:MM, e.g. 09:00 or 14:30.');
    if (endTime <= startTime) return setError('End time must be after start time.');
    if (workerIds.length === 0) return setError('Assign at least one worker.');

    setSaving(true);
    setError(null);
    try {
      await updateAppointment(appt.appointmentId, {
        jobId,
        assigneeIds: workerIds,
        start: `${date}T${startTime}:00`,
        end: `${date}T${endTime}:00`,
        notes: notes.trim(),
      });
      if (status !== appt.status) await updateStatus(appt.appointmentId, status);
      router.back(); // Details and Schedule reload when they come back into view
    } catch (e) {
      setError(errorMessage(e)); // e.g. "Worker already booked at that time"
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <ScreenHeader title="Edit Appointment" />
      <Body>
        <View style={{ gap: 12 }}>
          <Field label="Job*">
            <SelectBox value={job?.title ?? 'Unknown job'} placeholder="Select job" onPress={() => setSheet('job')} />
          </Field>
          <Field label="Location">
            <InputBox icon={icons.mapPin} value={job?.location || ''} placeholder="Comes from the job" editable={false} style={styles.faded} />
          </Field>
          <Field label="Date*" helper="YYYY-MM-DD">
            <InputBox icon={icons.calendarXLight} value={date} onChangeText={setDate} placeholder="2026-11-23" />
          </Field>
          <View style={styles.row}>
            <View style={styles.half}>
              <Field label="Start*" helper="HH:MM">
                <InputBox value={startTime} onChangeText={setStartTime} placeholder="09:00" />
              </Field>
            </View>
            <View style={styles.half}>
              <Field label="End*" helper="HH:MM">
                <InputBox value={endTime} onChangeText={setEndTime} placeholder="13:00" />
              </Field>
            </View>
          </View>
          <Field label="Assign workers*" helper={`${workerIds.length} workers selected`}>
            <SelectBox value={workerNames.join(', ')} placeholder="Select workers" onPress={() => setSheet('workers')} />
          </Field>
          <Field label="Notes">
            <InputBox value={notes} onChangeText={setNotes} placeholder="Add notes (optional)..." multiline />
          </Field>
          <Field label="Status" helper="Tap to change">
            <SelectBox
              value={statusLabels[status]}
              onPress={() => setStatus(statuses[(statuses.indexOf(status) + 1) % statuses.length])}
            />
          </Field>
        </View>

        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Button icon={icons.check} label={saving ? 'Saving…' : 'Save'} onPress={saving ? undefined : onSave} />
      </Body>

      {sheet === 'job' ? (
        <JobSelectionSheet title="Select job" onClose={() => setSheet(null)}>
          {jobs.map((j) => (
            <JobOption
              key={j.id}
              selected={j.id === jobId}
              title={j.title}
              subtitle={[j.duration, j.location].filter(Boolean).join(' ⋅ ')}
              onPress={() => {
                setJobId(j.id);
                setSheet(null);
              }}
            />
          ))}
        </JobSelectionSheet>
      ) : null}

      {sheet === 'workers' ? (
        <JobSelectionSheet title="Select workers" onClose={() => setSheet(null)}>
          {members.map((m) => (
            <PickRow
              key={m.id}
              checked={workerIds.includes(m.id)}
              title={m.fullName || m.email}
              subtitle={`${m.role} ⋅ ${m.skills.join(', ')}`}
              onPress={() => toggleWorker(m.id)}
            />
          ))}
        </JobSelectionSheet>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  faded: { flex: 1, fontFamily: Fonts.regular, fontSize: 16, lineHeight: 24, paddingVertical: 8, color: 'rgba(0,0,0,0.4)' },
  row: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
  loading: { fontFamily: Fonts.regular, fontSize: 14, lineHeight: 24, color: 'rgba(0,0,0,0.7)' },
  error: { fontFamily: Fonts.regular, fontSize: 14, color: '#DD3636', textAlign: 'center' },
});
