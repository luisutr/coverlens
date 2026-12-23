import { Ionicons } from '@expo/vector-icons';
import { Tabs, usePathname } from 'expo-router';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../../constants/theme';

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const bottomPad = Math.max(insets.bottom, 8);
  const tabBarHeight = 58 + bottomPad;
  const isScannerActive = pathname.includes('escaner');

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textDim,
        headerShown: false,
        tabBarStyle: {
          backgroundColor: theme.colors.background,
          borderTopColor: '#242a35',
          borderTopWidth: 1,
          height: tabBarHeight,
          paddingBottom: bottomPad,
          paddingTop: 6,
          overflow: 'visible',
        },
        tabBarItemStyle: {
          overflow: 'visible',
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Colección',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'game-controller' : 'game-controller-outline'}
              size={24}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="escaner"
        options={{
          title: 'Escáner',
          tabBarButton: ({ onPress, onLongPress }) => (
            <Pressable
              style={styles.centerTabBtn}
              onPress={onPress}
              onLongPress={onLongPress ?? undefined}
              accessibilityRole="tab"
              accessibilityState={{ selected: isScannerActive }}
              accessibilityLabel="Escáner"
            >
              <View
                style={[
                  styles.centerTabCircle,
                  isScannerActive && styles.centerTabCircleActive,
                ]}
              >
                <Ionicons name="barcode-outline" size={26} color="#ffffff" />
              </View>
              <Text
                style={[
                  styles.centerTabLabel,
                  isScannerActive && styles.centerTabLabelActive,
                ]}
                numberOfLines={1}
              >
                Escáner
              </Text>
            </Pressable>
          ),
        }}
      />
      <Tabs.Screen
        name="ajustes"
        options={{
          title: 'Ajustes',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'settings' : 'settings-outline'}
              size={24}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  centerTabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  centerTabCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    marginTop: -18,
    backgroundColor: theme.colors.primary,
    borderWidth: 3,
    borderColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: theme.colors.primary,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.45,
        shadowRadius: 8,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  centerTabCircleActive: {
    backgroundColor: '#1a8cff',
    borderColor: '#80c1ff',
  },
  centerTabLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
    color: '#c8ddf5',
  },
  centerTabLabelActive: {
    color: theme.colors.primary,
  },
});
