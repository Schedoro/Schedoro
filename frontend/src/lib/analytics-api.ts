import { useCallback } from 'react';
 
import { useTeamRequest } from '@/lib/appointment-api';
 

export type UtilizationMetric = {
  teamMemberId: string;
  name: string;
  scheduledHours: number;
  maxWeeklyHours: number;
  utilizationPercent: number;
};
 

export type ScheduleSummary = {
  totalHours: number;
  averageHoursPerWorker: number;
  appointmentCount: number;
  averageAppointmentHours: number;
  busiestDay: string | null; // "YYYY-MM-DD"
  appointmentsPerDay: { date: string; appointments: number }[];
};


export function useAnalyticsApi() {
  const request = useTeamRequest();
 
  
  const getUtilization = useCallback(
    (start: string, end: string) =>
      request<UtilizationMetric[]>(`/analytics/utilization?start=${start}&end=${end}`),
    [request],
  );
 
  
  const getSummary = useCallback(
    (start: string, end: string) => request<ScheduleSummary>(`/analytics/summary?start=${start}&end=${end}`),
    [request],
  );

  return { getUtilization, getSummary };
}
 