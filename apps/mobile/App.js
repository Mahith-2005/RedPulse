import React, { useState, useEffect, useRef } from 'react';
import { View, Text, ActivityIndicator, Alert } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { io } from 'socket.io-client';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

import { AppContext } from './src/context/AppContext';
import { api, setApiBaseUrl, setAuthToken } from './src/api';
import { COLORS } from './src/theme';

import HomeScreen from './src/screens/HomeScreen';
import BloodStockScreen from './src/screens/BloodStockScreen';
import RequestBloodScreen from './src/screens/RequestBloodScreen';
import AIAssistantScreen from './src/screens/AIAssistantScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import EmergencyAlertScreen from './src/screens/EmergencyAlertScreen';
import TrackingScreen from './src/screens/TrackingScreen';
import LoginScreen from './src/screens/LoginScreen';
import IndustrialBackground from './src/components/IndustrialBackground';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

// Determine dynamic host with fallback to local Wi-Fi IP
const hostUri = Constants.expoConfig?.hostUri || '';
const detectedHost = hostUri.split(':')[0] || '192.168.29.113';
const DEFAULT_SERVER_URL = `http://${detectedHost}:3001`;

function TabIcon({ name, focused }) {
  return (
    <Ionicons
      name={focused ? name : `${name}-outline`}
      size={21}
      color={focused ? COLORS.red : COLORS.textMuted}
    />
  );
}

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: COLORS.surface,
          borderTopColor: COLORS.border,
          borderTopWidth: 1,
          paddingBottom: 6,
          paddingTop: 6,
          height: 60,
        },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '700', letterSpacing: 0.2 },
        tabBarActiveTintColor: COLORS.red,
        tabBarInactiveTintColor: COLORS.textMuted,
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          tabBarIcon: ({ focused }) => <TabIcon name="shield-checkmark" focused={focused} />,
          tabBarLabel: 'Home',
        }}
      />
      <Tab.Screen
        name="Stock"
        component={BloodStockScreen}
        options={{
          tabBarIcon: ({ focused }) => <TabIcon name="water" focused={focused} />,
          tabBarLabel: 'Blood Stock',
        }}
      />
      <Tab.Screen
        name="Request"
        component={RequestBloodScreen}
        options={{
          tabBarIcon: ({ focused }) => <TabIcon name="pulse" focused={focused} />,
          tabBarLabel: 'Emergency',
        }}
      />
      <Tab.Screen
        name="AI"
        component={AIAssistantScreen}
        options={{
          tabBarIcon: ({ focused }) => <TabIcon name="chatbox-ellipses" focused={focused} />,
          tabBarLabel: 'Redplus AI',
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarIcon: ({ focused }) => <TabIcon name="person" focused={focused} />,
          tabBarLabel: 'Profile',
        }}
      />
    </Tab.Navigator>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [donor, setDonor] = useState(null);
  const [socket, setSocket] = useState(null);
  const [pendingAlert, setPendingAlert] = useState(null);
  const [loading, setLoading] = useState(true);
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [apiBase, setApiBase] = useState(`${DEFAULT_SERVER_URL}/api`);
  const navRef = useRef(null);

  // Initialize API and load saved config + persistent session
  useEffect(() => {
    async function initApp() {
      try {
        // 1. Load saved server URL
        const savedUrl = await AsyncStorage.getItem('rp_api_base');
        const activeUrl = savedUrl || DEFAULT_SERVER_URL;
        setServerUrl(activeUrl);
        const activeApiBase = activeUrl.endsWith('/api') ? activeUrl : `${activeUrl}/api`;
        setApiBase(activeApiBase);
        setApiBaseUrl(activeApiBase);

        // 2. Load saved authentication session
        const savedSession = await AsyncStorage.getItem('rp_auth_session');
        if (savedSession) {
          const session = JSON.parse(savedSession);
          if (session?.token && session?.user) {
            setUser(session.user);
            setAuthToken(session.token);

            // If user is donor, load donor profile
            if (session.user.role === 'DONOR') {
              loadDonorProfile(session.token);
            }
          }
        }
      } catch (err) {
        console.warn('Init error:', err.message);
      } finally {
        setLoading(false);
      }
    }
    initApp();
  }, []);

  async function updateApiBase(newUrl) {
    if (!newUrl) return false;
    try {
      const formatted = newUrl.endsWith('/') ? newUrl.slice(0, -1) : newUrl;
      const cleanUrl = formatted.endsWith('/api') ? formatted.slice(0, -4) : formatted;
      const finalApiBase = `${cleanUrl}/api`;

      await AsyncStorage.setItem('rp_api_base', cleanUrl);
      setServerUrl(cleanUrl);
      setApiBase(finalApiBase);
      setApiBaseUrl(finalApiBase);

      if (socket) {
        socket.disconnect();
        const newSock = io(cleanUrl, { transports: ['websocket', 'polling'] });
        setSocket(newSock);
      }
      return true;
    } catch {
      Alert.alert('Settings Error', 'Failed to save server URL');
      return false;
    }
  }

  async function login(email, password) {
    const data = await api.login(email, password);
    const token = data.access_token;
    const userData = { ...data.user, token };

    setUser(userData);
    setAuthToken(token);
    await AsyncStorage.setItem('rp_auth_session', JSON.stringify({ user: userData, token }));

    if (userData.role === 'DONOR') {
      await loadDonorProfile(token);
    }
    return data;
  }

  async function register(payload) {
    const data = await api.register(payload);
    const token = data.access_token;
    const userData = { ...data.user, token };

    setUser(userData);
    setAuthToken(token);
    await AsyncStorage.setItem('rp_auth_session', JSON.stringify({ user: userData, token }));

    if (userData.role === 'DONOR') {
      await loadDonorProfile(token);
    }
    return data;
  }

  async function logout() {
    try {
      await AsyncStorage.removeItem('rp_auth_session');
    } catch {}
    setUser(null);
    setDonor(null);
    setAuthToken(null);
    if (socket) socket.disconnect();
  }

  async function loadDonorProfile(token) {
    try {
      const donorData = await api.getDonorMe();
      if (donorData && !donorData.statusCode) {
        setDonor(donorData);
      }
    } catch (err) {
      console.warn('Failed to load donor profile:', err.message);
    }
  }

  // Socket setup
  useEffect(() => {
    if (!user) return;
    const sock = io(serverUrl, { transports: ['websocket', 'polling'] });

    sock.on('connect', () => {
      if (donor?.id) sock.emit('join_donor', { donorId: donor.id });
    });

    sock.on('emergency_alert', data => {
      setPendingAlert(data);
      navRef.current?.navigate('Alert', { alert: data });
    });

    sock.on('REQUEST_FILLED', () => setPendingAlert(null));

    setSocket(sock);
    return () => sock.disconnect();
  }, [user, donor, serverUrl]);

  const contextValue = {
    user,
    setUser,
    donor,
    setDonor,
    socket,
    pendingAlert,
    setPendingAlert,
    apiBase,
    updateApiBase,
    login,
    register,
    logout,
    loadDonorProfile,
  };

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: COLORS.base,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator color={COLORS.red} size="large" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppContext.Provider value={contextValue}>
          <IndustrialBackground />
          <NavigationContainer ref={navRef} theme={{ colors: { background: 'transparent' } }}>
            <StatusBar style="light" backgroundColor={COLORS.base} />
            <Stack.Navigator screenOptions={{ headerShown: false }}>
              {!user ? (
                <Stack.Screen name="Login" component={LoginScreen} />
              ) : (
                <>
                  <Stack.Screen name="Main" component={MainTabs} />
                  <Stack.Screen
                    name="Alert"
                    component={EmergencyAlertScreen}
                    options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
                  />
                  <Stack.Screen name="Tracking" component={TrackingScreen} />
                </>
              )}
            </Stack.Navigator>
          </NavigationContainer>
        </AppContext.Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
