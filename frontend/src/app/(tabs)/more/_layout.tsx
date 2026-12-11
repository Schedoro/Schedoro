import { Stack } from 'expo-router';

import { useTeams } from '@/context/teams';

export default function MoreLayout() {
  const { selectedTeam, teams } = useTeams();
  // workers can't open analytics
  const isWorker = (selectedTeam ?? teams[0])?.myRole === 'worker';

  return (
    <Stack screenOptions={{ headerBackVisible: false, gestureEnabled: false, animation: 'none' }}>
      <Stack.Screen name="index" options={{ title: 'More', headerShown: false }} />
      <Stack.Protected guard={!isWorker}>
        <Stack.Screen name="analytics" options={{ title: 'Analytics', headerShown: false }} />
      </Stack.Protected>
      <Stack.Screen name="profile" options={{ title: 'Profile', headerShown: false }} />
    </Stack>
  );
}
