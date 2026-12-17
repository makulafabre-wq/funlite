import { Tabs } from 'expo-router';
import { FuntokTabBar } from '../../components/BottomNav';

/**
 * Fun, Market, Chat and Profile stay open side by side like a real app:
 * switching tabs is instant, with no reload, blink or zoom.
 */
export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FuntokTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        animation: 'none',
        lazy: true,
        sceneStyle: { backgroundColor: '#000000' },
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="market" />
      <Tabs.Screen name="chat" />
      <Tabs.Screen name="me" />
    </Tabs>
  );
}
