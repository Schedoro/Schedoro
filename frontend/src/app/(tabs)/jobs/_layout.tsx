import { Stack } from 'expo-router';

import { useCanManageTeam } from '@/context/teams';

export const unstable_settings = { initialRouteName: 'index' };

export default function JobsLayout() {
  // workers can't reach create/edit even by link, they land back on the jobs list
  const canManage = useCanManageTeam();

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFFFFF' } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="[id]" />
      <Stack.Protected guard={canManage}>
        <Stack.Screen name="create" />
        <Stack.Screen name="edit" />
      </Stack.Protected>
    </Stack>
  );
}
