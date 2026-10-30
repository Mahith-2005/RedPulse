import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { COLORS } from '../theme';

function ETADisplay({ seconds }) {
  const m = Math.floor((seconds || 0) / 60);
  const s = (seconds || 0) % 60;
  return (
    <Text style={styles.etaTime}>
      {String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}
    </Text>
  );
}

function LiveDot() {
  const blink = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 0.2, duration: 600, useNativeDriver: true }),
        Animated.timing(blink, { toValue: 1, duration: 600, useNativeDriver: true }),
      ])
    ).start();
  }, [blink]);
  return <Animated.View style={[styles.liveDot, { opacity: blink }]} />;
}

export default function TrackingScreen({ navigation, route }) {
  const { socket } = useApp();
  const requestId = route.params?.requestId;
  const hospitalName = route.params?.hospitalName || 'Sector Hospital';
  const bloodGroup = route.params?.bloodGroup || 'Blood Unit';

  const [tracking, setTracking] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [completing, setCompleting] = useState(false);
  const [locationSim, setLocationSim] = useState({ lat: 19.0760, lng: 72.8777 });

  // Fetch tracking session
  useEffect(() => {
    if (!requestId) return;
    async function load() {
      try {
        const data = await api.getTracking(requestId);
        if (data) setTracking(data);
      } catch (err) {
        console.warn('Tracking fetch note:', err.message);
      }
    }
    load();
    const interval = setInterval(load, 5000);
    return () => clearInterval(interval);
  }, [requestId]);

  // Elapsed timer
  useEffect(() => {
    const t = setInterval(() => setElapsed(e => e + 1), 1000);
    return () => clearInterval(t);
  }, []);

  // Periodic simulated coordinates sync
  useEffect(() => {
    if (!requestId) return;
    const interval = setInterval(() => {
      const newLat = locationSim.lat + (Math.random() - 0.48) * 0.0008;
      const newLng = locationSim.lng + (Math.random() - 0.48) * 0.0008;
      setLocationSim({ lat: newLat, lng: newLng });

      api.updateTrackingLocation(requestId, newLat, newLng).catch(() => {});
    }, 4000);
    return () => clearInterval(interval);
  }, [requestId, locationSim]);

  // WebSocket tracking updates
  useEffect(() => {
    if (!socket) return;
    const handleUpdate = data => {
      if (data.requestId === requestId || !data.requestId) {
        setTracking(prev => ({ ...prev, ...data }));
      }
    };
    socket.on('tracking_update', handleUpdate);
    return () => socket.off('tracking_update', handleUpdate);
  }, [socket, requestId]);

  async function markComplete() {
    setCompleting(true);
    try {
      if (requestId) {
        await api.completeTracking(requestId);
      }
      Alert.alert(
        'Mission Completed',
        'Donation and interception fulfilled successfully. Thank you for saving lives!',
        [
          {
            text: 'OK',
            onPress: () => navigation.reset({ index: 0, routes: [{ name: 'Main' }] }),
          },
        ]
      );
    } catch {
      navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
    } finally {
      setCompleting(false);
    }
  }

  const distKm = tracking?.distance_remaining_km?.toFixed(2) || '0.95';
  const etaSec = tracking?.eta_seconds ?? Math.max(0, 360 - elapsed);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <LiveDot />
          <Text style={styles.headerText}>LIVE TACTICAL TRACKING</Text>
        </View>

        {/* Main ETA card */}
        <View style={styles.etaCard}>
          <Text style={styles.etaLabel}>Estimated Arrival Window</Text>
          <ETADisplay seconds={etaSec} />
          <Text style={styles.etaSub}>
            {distKm} km remaining • Target: {hospitalName}
          </Text>
        </View>

        {/* Progress steps */}
        <View style={styles.stepsContainer}>
          <Step icon="✅" label="Request Accepted & Routed" done />
          <StepLine done />
          <Step icon="🚗" label="En Route to Medical Center" active />
          <StepLine />
          <Step icon="🏥" label="Facility Check-in & Cross-Match" />
          <StepLine />
          <Step icon="🩸" label="Donation Transfusion Complete" />
        </View>

        {/* Info row */}
        <View style={styles.infoRow}>
          <InfoChip
            icon="⏱"
            label="Elapsed"
            value={`${Math.floor(elapsed / 60)}m ${elapsed % 60}s`}
          />
          <InfoChip icon="📡" label="Telemetry" value="Live Lock" color={COLORS.green} />
          <InfoChip icon="📍" label="Distance" value={`${distKm} km`} />
        </View>

        {/* Map / GPS Telemetry Card */}
        <View style={styles.mapPlaceholder}>
          <Ionicons name="navigate" size={32} color={COLORS.blue} style={{ marginBottom: 6 }} />
          <Text style={styles.coordText}>
            {locationSim.lat.toFixed(5)}, {locationSim.lng.toFixed(5)}
          </Text>
          <Text style={styles.coordSub}>Live GPS coordinates syncing to central command...</Text>
        </View>

        {/* Complete button */}
        <TouchableOpacity
          style={styles.completeBtn}
          onPress={markComplete}
          disabled={completing}
          activeOpacity={0.85}
        >
          {completing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.completeBtnText}>✅ Mark Donation Complete</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function Step({ icon, label, done, active }) {
  return (
    <View style={[styles.step, active && styles.stepActive]}>
      <Text style={{ fontSize: 16 }}>{icon}</Text>
      <Text
        style={[
          styles.stepLabel,
          { color: done ? COLORS.green : active ? COLORS.textPrimary : COLORS.textMuted },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

function StepLine({ done }) {
  return <View style={[styles.stepLine, done && { backgroundColor: COLORS.green }]} />;
}

function InfoChip({ icon, label, value, color }) {
  return (
    <View style={styles.infoChip}>
      <Text style={{ fontSize: 16 }}>{icon}</Text>
      <Text style={{ fontSize: 10, color: COLORS.textMuted, fontWeight: '700' }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: '800', color: color || COLORS.textPrimary }}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.base },
  container: { flex: 1, padding: 20, gap: 14, justifyContent: 'space-between' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    color: COLORS.red,
    textTransform: 'uppercase',
  },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.red },
  etaCard: {
    backgroundColor: 'rgba(59,130,246,0.1)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.3)',
    padding: 20,
    alignItems: 'center',
  },
  etaLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  etaTime: {
    fontSize: 52,
    fontWeight: '900',
    color: COLORS.blue,
    fontVariant: ['tabular-nums'],
    letterSpacing: -2,
  },
  etaSub: { fontSize: 13, color: COLORS.textSecondary, marginTop: 4, fontWeight: '600' },
  stepsContainer: { gap: 2 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 10 },
  stepActive: {
    backgroundColor: 'rgba(59,130,246,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.2)',
  },
  stepLabel: { fontSize: 13, fontWeight: '700' },
  stepLine: { width: 2, height: 14, backgroundColor: COLORS.border, marginLeft: 19 },
  infoRow: { flexDirection: 'row', gap: 10 },
  infoChip: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    alignItems: 'center',
    gap: 3,
  },
  mapPlaceholder: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  coordText: { fontFamily: 'monospace', fontSize: 13, color: COLORS.blue, fontWeight: '700' },
  coordSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 4 },
  completeBtn: {
    backgroundColor: COLORS.green,
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    shadowColor: COLORS.green,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  completeBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
