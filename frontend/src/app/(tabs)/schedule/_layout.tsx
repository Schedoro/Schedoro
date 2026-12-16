import { Stack } from 'expo-router';

import { ScheduleSelectionProvider } from '@/context/schedule-selection';
import { useCanManageTeam } from '@/context/teams';

export const unstable_settings = { anchor: 'index' };

// the provider keeps the picked jobs and workers while moving between Generate Schedule and Select Jobs
export default function ScheduleLayout() {
  // workers only view the schedule, so the screens that change it are off for them (even by link)
  const canManage = useCanManageTeam();

  return (
    <ScheduleSelectionProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="details" />
        <Stack.Protected guard={canManage}>
          <Stack.Screen name="create" />
          <Stack.Screen name="edit" />
          <Stack.Screen name="generate" />
          <Stack.Screen name="review" />
          <Stack.Screen name="select-jobs" />
          <Stack.Screen name="select-workers" />
        </Stack.Protected>
      </Stack>
    </ScheduleSelectionProvider>
  );
}
