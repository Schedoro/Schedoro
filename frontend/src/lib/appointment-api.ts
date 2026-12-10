import { useCallback } from 'react';
 
import { useTeams } from '@/context/teams';
import { useApi } from '@/lib/api';
 
// shapes from backend/models.py
export type AppointmentStatus = 'Pending' | 'Scheduled' | 'In-Progress' | 'Completed' | 'Cancelled';
 
export type AppointmentInput = {
  jobId: string;
  assigneeIds: string[];
  start: string; // "2026-11-23T10:00:00", team local time
  end: string;
  notes: string;
};
 
export type Appointment = AppointmentInput & { 
  appointmentId: string;
  teamId: string;
  status: AppointmentStatus;
  statusUpdatedBy: string | null;
  statusUpdatedAt: string | null;
};
 
/** Calls the team's backend route and returns the JSON body, or throws an Error with a readable message. */
export function useTeamRequest() {
  const api = useApi();
  const { selectedTeam } = useTeams();
  const teamId = selectedTeam?.id;
 
  return useCallback(
    async <T>(path: string, init?: RequestInit): Promise<T> => {
      if (!teamId) throw new Error('Pick a team first.');
      let res: Response;
      try {
        res = await api(`/teams/${encodeURIComponent(teamId)}${path}`, init);
      } catch {
        throw new Error('Can’t reach the Schedoro server. Check your connection and try again.');
      }
      if (res.status === 204) return undefined as T; // e.g. DELETE, no body
      if (res.ok) return res.json();
      if (res.status === 401) throw new Error('The server couldn’t verify your sign-in. Try signing out and back in.');
      let message = `Something went wrong on the server (error ${res.status}).`;
      try {
        const body = await res.json();
        if (typeof body?.detail === 'string') message = body.detail;
        else if (res.status === 422) message = 'Some of the details aren’t valid. Check the form and try again.';
      } catch {
        // not json, keep the message above
      }
      throw new Error(message);
    },
    [api, teamId],
  );
}
 
/** AppointmentApi from the Manual Scheduling design. */
export function useAppointmentApi() {
  const request = useTeamRequest();
 
  const createAppointment = useCallback(
    (data: AppointmentInput) =>
      request<Appointment>('/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    [request],
  );
 
  // date is "YYYY-MM-DD"
  const getAppointments = useCallback(
    (date: string, days = 1) => request<Appointment[]>(`/appointments?date=${date}&days=${days}`),
    [request],
  );
 
  const getAppointment = useCallback(
    (id: string) => request<Appointment>(`/appointments/${encodeURIComponent(id)}`),
    [request],
  );
 
  // Edit an Appointment. 409 "Worker already booked at that time" if it clashes with another appointment
  const updateAppointment = useCallback(
    (id: string, data: AppointmentInput) =>
      request<Appointment>(`/appointments/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    [request],
  );

  const updateStatus = useCallback(
    (id: string, status: AppointmentStatus) =>
      request<Appointment>(`/appointments/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      }),
    [request],
  );

  const deleteAppointment = useCallback(
    (id: string) => request<void>(`/appointments/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    [request],
  );

  return { createAppointment, getAppointments, getAppointment, updateAppointment, updateStatus, deleteAppointment };
}
 

 
const pad = (n: number) => String(n).padStart(2, '0');
 

export function toDateString(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
 

export function formatTime(iso: string) {
  const [h, m] = iso.slice(11, 16).split(':').map(Number);
  return `${pad(h % 12 || 12)}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}
 

export function formatDuration(start: string, end: string) {
  const minutes = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ') || '0m';
}
 

export function formatDate(iso: string) {
  const [y, mo, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, mo - 1, d).toLocaleDateString('en-US', {
    weekday: 'long', month: 'short', day: 'numeric', year: 'numeric',
  });
}
 