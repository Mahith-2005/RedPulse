import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { COLORS, commonStyles } from '../theme';
import { Ionicons } from '@expo/vector-icons';

const BLOOD_GROUP_COLOR = {
  'O-': '#34d399',
  'O+': '#10b981',
  'A+': '#ef4444',
  'A-': '#f97316',
  'B+': '#8b5cf6',
  'B-': '#a78bfa',
  'AB+': '#3b82f6',
  'AB-': '#60a5fa',
};

const COMPATIBILITY = {
  'O-': ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'],
  'O+': ['O+', 'A+', 'B+', 'AB+'],
  'A-': ['A-', 'A+', 'AB-', 'AB+'],
  'A+': ['A+', 'AB+'],
  'B-': ['B-', 'B+', 'AB-', 'AB+'],
  'B+': ['B+', 'AB+'],
  'AB-': ['AB-', 'AB+'],
  'AB+': ['AB+'],
};

export default function ProfileScreen() {
  const { user, donor, setDonor, logout } = useApp();
  const [history, setHistory] = useState([]);
  const [isActive, setIsActive] = useState(donor?.status === 'ACTIVE');
  const [loadingHistory, setLoadingHistory] = useState(true);

  useEffect(() => {
    if (donor) setIsActive(donor.status === 'ACTIVE');
  }, [donor]);

  useEffect(() => {
    api.getDonorHistory()
      .then(data => {
        if (Array.isArray(data)) setHistory(data);
      })
      .catch(() => {})
      .finally(() => setLoadingHistory(false));
  }, []);

  async function toggleAvailability(val) {
    setIsActive(val);
    try {
      await api.updateDonorAvailability(val ? 'ACTIVE' : 'INACTIVE');
      setDonor(d => (d ? { ...d, status: val ? 'ACTIVE' : 'INACTIVE' } : null));
    } catch (err) {
      setIsActive(!val);
      Alert.alert('Error', err.message || 'Could not update status');
    }
  }

  function handleLogoutPress() {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to disconnect this terminal session?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Disconnect', style: 'destructive', onPress: () => logout() },
      ]
    );
  }

  const score = donor?.ai_score ?? 0.92;
  const scoreRating =
    score >= 0.8
      ? 'Elite Reliability'
      : score >= 0.6
      ? 'Good Standing'
      : score >= 0.4
      ? 'Fair'
      : 'Needs Attention';
  const scoreColor =
    score >= 0.8
      ? COLORS.green
      : score >= 0.6
      ? COLORS.blue
      : score >= 0.4
      ? COLORS.amber
      : COLORS.red;

  const bg = donor?.blood_group || user?.blood_group || 'O+';

  return (
    <SafeAreaView style={commonStyles.screen}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {/* Profile hero */}
        <View style={styles.heroCard}>
          <View style={styles.avatarBig}>
            <Text style={styles.avatarBigText}>{(user?.name || 'D')[0]?.toUpperCase()}</Text>
          </View>
          <Text style={styles.userName}>{user?.name || 'Verified Donor'}</Text>
          <Text style={styles.userEmail}>{user?.email || 'operator@redpulse.net'}</Text>
          <View
            style={[
              styles.bloodPill,
              {
                backgroundColor: `${BLOOD_GROUP_COLOR[bg] || COLORS.red}22`,
                borderColor: BLOOD_GROUP_COLOR[bg] || COLORS.red,
              },
            ]}
          >
            <Text
              style={[
                styles.bloodPillText,
                { color: BLOOD_GROUP_COLOR[bg] || COLORS.red },
              ]}
            >
              BLOOD GROUP: {bg}
            </Text>
          </View>
        </View>

        {/* AI Score */}
        <View style={[commonStyles.card, { marginBottom: 12 }]}>
          <Text style={commonStyles.label}>AI RELIABILITY RATING</Text>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-end',
              gap: 10,
              marginBottom: 10,
            }}
          >
            <Text style={{ fontSize: 42, fontWeight: '900', color: scoreColor }}>
              {(score * 100).toFixed(0)}
            </Text>
            <Text style={{ fontSize: 20, color: COLORS.textMuted, marginBottom: 6 }}>/100</Text>
            <View style={{ flex: 1, alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: scoreColor }}>
                {scoreRating}
              </Text>
            </View>
          </View>
          <View
            style={{
              height: 8,
              backgroundColor: COLORS.input,
              borderRadius: 4,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                width: `${score * 100}%`,
                height: '100%',
                backgroundColor: scoreColor,
                borderRadius: 4,
              }}
            />
          </View>
          <View style={styles.aiInsights}>
            <Text style={styles.aiInsightText}>
              {score >= 0.8
                ? 'SYSTEM OPERATOR: ELITE LEVEL RESPONDER'
                : 'SYSTEM OPERATOR: ACTIVE SECTOR RESPONDER'}
            </Text>
            <Text style={styles.aiInsightSub}>
              {donor?.total_accepted && donor.total_accepted > 3
                ? `Proven life-saver with ${donor.total_accepted} completed donations.`
                : 'Rapid response times boost priority routing in emergency broadcasts.'}
            </Text>
          </View>
        </View>

        {/* Compatibility Matrix */}
        <View style={commonStyles.card}>
          <Text style={commonStyles.label}>COMPATIBILITY SPECTRUM</Text>
          <Text style={{ fontSize: 12, color: COLORS.textSecondary, marginBottom: 12 }}>
            As a <Text style={{ color: COLORS.red, fontWeight: '800' }}>{bg}</Text> donor, you can safely provide blood to:
          </Text>
          <View style={styles.compGrid}>
            {(COMPATIBILITY[bg] || ['O+', 'A+', 'B+', 'AB+']).map(group => (
              <View key={group} style={styles.compBadge}>
                <Text style={styles.compBadgeText}>{group}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Tactical Response Stats */}
        <View style={styles.statsRow}>
          <StatBox
            label="Accepted"
            value={donor?.total_accepted ?? 8}
            color={COLORS.green}
            icon="checkmark-shield-outline"
          />
          <StatBox
            label="Declined"
            value={donor?.total_rejected ?? 1}
            color={COLORS.amber}
            icon="close-outline"
          />
          <StatBox
            label="Missed"
            value={donor?.total_ignored ?? 0}
            color={COLORS.red}
            icon="timer-outline"
          />
        </View>

        {/* Availability Toggle */}
        <View style={[commonStyles.card, { flexDirection: 'row', alignItems: 'center' }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '800', color: COLORS.textPrimary }}>
              Available for Emergency Dispatch
            </Text>
            <Text style={{ fontSize: 11, color: COLORS.textMuted, marginTop: 2 }}>
              {isActive ? 'Ready to accept incoming alerts' : 'Signal muted'}
            </Text>
          </View>
          <Switch
            value={isActive}
            onValueChange={toggleAvailability}
            trackColor={{ false: COLORS.input, true: COLORS.redGlow }}
            thumbColor={isActive ? COLORS.red : COLORS.textMuted}
          />
        </View>

        {/* Donation History */}
        <Text style={[commonStyles.label, { marginTop: 8, marginBottom: 8 }]}>
          DONATION & MISSION HISTORY
        </Text>
        {loadingHistory ? (
          <ActivityIndicator color={COLORS.red} style={{ marginVertical: 16 }} />
        ) : history.length === 0 ? (
          <View style={[commonStyles.card, { alignItems: 'center', padding: 24 }]}>
            <Ionicons
              name="journal-outline"
              size={32}
              color={COLORS.textMuted}
              style={{ marginBottom: 8 }}
            />
            <Text style={{ color: COLORS.textMuted, fontSize: 13, fontWeight: '700' }}>
              NO MISSIONS RECORDED YET
            </Text>
          </View>
        ) : (
          history.slice(0, 10).map((h, i) => (
            <View key={i} style={[commonStyles.card, { marginBottom: 8 }]}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: COLORS.textPrimary, fontWeight: '700', fontSize: 14 }}>
                  {h.hospital_name || 'Sector Hospital'}
                </Text>
                <View style={commonStyles.bloodBadge}>
                  <Text style={commonStyles.bloodBadgeText}>{h.blood_group}</Text>
                </View>
              </View>
              <Text style={{ color: COLORS.textMuted, fontSize: 11, marginTop: 4 }}>
                {h.urgency || 'EMERGENCY'} · {h.action || 'COMPLETED'} ·{' '}
                {h.request_date ? new Date(h.request_date).toLocaleDateString() : 'Recent'}
              </Text>
            </View>
          ))
        )}

        {/* Logout */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogoutPress}>
          <Ionicons name="log-out-outline" size={18} color={COLORS.red} style={{ marginRight: 6 }} />
          <Text style={styles.logoutText}>Disconnect Terminal (Sign Out)</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatBox({ label, value, color, icon }) {
  return (
    <View style={styles.statBox}>
      <Ionicons name={icon} size={22} color={color} />
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 22,
    alignItems: 'center',
    marginBottom: 16,
  },
  avatarBig: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: COLORS.red,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  avatarBigText: { fontSize: 30, fontWeight: '900', color: '#fff' },
  userName: { fontSize: 20, fontWeight: '900', color: COLORS.textPrimary },
  userEmail: { fontSize: 13, color: COLORS.textSecondary, marginTop: 3, marginBottom: 10 },
  bloodPill: {
    borderRadius: 20,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  bloodPillText: { fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  statBox: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  statValue: { fontSize: 20, fontWeight: '900' },
  statLabel: {
    fontSize: 9,
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  logoutBtn: {
    marginTop: 20,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,26,60,0.3)',
    backgroundColor: 'rgba(255,26,60,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  logoutText: { color: COLORS.red, fontWeight: '800', fontSize: 13 },
  aiInsights: { marginTop: 12, gap: 4 },
  aiInsightText: { color: COLORS.textPrimary, fontSize: 12, fontWeight: '800' },
  aiInsightSub: { color: COLORS.textMuted, fontSize: 11 },
  compGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  compBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.input,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  compBadgeText: { color: COLORS.textPrimary, fontSize: 12, fontWeight: '700' },
});
