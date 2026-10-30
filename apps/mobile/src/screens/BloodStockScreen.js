import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Modal,
  TextInput,
  Alert,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { COLORS, commonStyles } from '../theme';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const BLOOD_COLORS = {
  'A+': '#ef4444',
  'A-': '#f97316',
  'B+': '#8b5cf6',
  'B-': '#a78bfa',
  'AB+': '#3b82f6',
  'AB-': '#60a5fa',
  'O+': '#10b981',
  'O-': '#34d399',
};

function getStockStatus(count) {
  if (!count || count <= 0) return { label: 'CRITICAL', color: COLORS.red, bg: 'rgba(255,26,60,0.12)' };
  if (count <= 3) return { label: 'LOW', color: COLORS.amber, bg: 'rgba(245,158,11,0.12)' };
  return { label: 'HEALTHY', color: COLORS.green, bg: 'rgba(16,185,129,0.12)' };
}

export default function BloodStockScreen({ navigation }) {
  const { user, socket } = useApp();
  const [hospitals, setHospitals] = useState([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [restockModalVisible, setRestockModalVisible] = useState(false);
  const [targetGroup, setTargetGroup] = useState('O+');
  const [targetUnits, setTargetUnits] = useState('5');
  const [restockSubmitting, setRestockSubmitting] = useState(false);

  const fetchStock = useCallback(async () => {
    try {
      const data = await api.getHospitals();
      if (Array.isArray(data)) {
        setHospitals(data);
      }
    } catch (err) {
      console.warn('Failed to fetch hospital stock:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchStock();
    const interval = setInterval(fetchStock, 15000);
    return () => clearInterval(interval);
  }, [fetchStock]);

  // Live WebSocket listener for stock updates
  useEffect(() => {
    if (!socket) return;
    const handleStockUpdate = ({ hospitalId, stock }) => {
      setHospitals(prev =>
        prev.map(h => (h.id === hospitalId ? { ...h, blood_stock: stock } : h))
      );
    };
    socket.on('blood_stock_update', handleStockUpdate);
    return () => socket.off('blood_stock_update', handleStockUpdate);
  }, [socket]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchStock();
  };

  // Compute aggregate stock across all hospitals
  const aggregateStock = BLOOD_GROUPS.reduce((acc, bg) => {
    acc[bg] = hospitals.reduce((sum, h) => sum + (h.blood_stock?.[bg] || 0), 0);
    return acc;
  }, {});

  const currentHospital =
    selectedHospitalId === 'ALL'
      ? null
      : hospitals.find(h => h.id === selectedHospitalId);

  const currentStock = currentHospital
    ? currentHospital.blood_stock || {}
    : aggregateStock;

  const totalUnits = Object.values(currentStock).reduce(
    (sum, val) => sum + (Number(val) || 0),
    0
  );

  async function handleQuickStockChange(group, delta) {
    if (selectedHospitalId === 'ALL') {
      Alert.alert(
        'Select Facility',
        'Please select a specific hospital to modify inventory levels.'
      );
      return;
    }

    const currentUnits = currentStock[group] || 0;
    const newUnits = Math.max(0, currentUnits + delta);
    if (newUnits === currentUnits) return;

    try {
      const updatedStock = { ...currentStock, [group]: newUnits };
      // Optimistic update
      setHospitals(prev =>
        prev.map(h =>
          h.id === selectedHospitalId
            ? { ...h, blood_stock: updatedStock }
            : h
        )
      );

      await api.updateHospitalStock(selectedHospitalId, updatedStock);
      await api.recordStockTransaction(selectedHospitalId, {
        bloodGroup: group,
        units: Math.abs(delta),
        deltaUnits: delta,
        type: delta > 0 ? 'DONATION_RECEIVED' : 'PATIENT_TRANSFUSION',
        notes: `Quick Mobile app ${delta > 0 ? '+1 addition' : '-1 dispatch'}`,
      }).catch(() => {});
    } catch (err) {
      Alert.alert('Update Failed', err.message);
      fetchStock();
    }
  }

  async function handleExecuteRestock() {
    if (!selectedHospitalId || selectedHospitalId === 'ALL') {
      Alert.alert('Selection Error', 'Select a target facility first.');
      return;
    }
    const units = parseInt(targetUnits, 10);
    if (!units || units <= 0) {
      Alert.alert('Invalid Units', 'Please enter a valid unit quantity.');
      return;
    }

    setRestockSubmitting(true);
    try {
      const currentUnits = currentStock[targetGroup] || 0;
      const newStock = { ...currentStock, [targetGroup]: currentUnits + units };

      await api.updateHospitalStock(selectedHospitalId, newStock);
      await api.recordStockTransaction(selectedHospitalId, {
        bloodGroup: targetGroup,
        units,
        deltaUnits: units,
        type: 'INVENTORY_RESTOCK',
        notes: `Mobile restock operation of ${units} units`,
      });

      setHospitals(prev =>
        prev.map(h =>
          h.id === selectedHospitalId ? { ...h, blood_stock: newStock } : h
        )
      );

      setRestockModalVisible(false);
      Alert.alert(
        'Inventory Restocked',
        `Successfully added ${units} units of ${targetGroup} to ${currentHospital?.name}.`
      );
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setRestockSubmitting(false);
    }
  }

  function handleTriggerEmergency(group) {
    navigation.navigate('Request', { prefillBloodGroup: group });
  }

  return (
    <SafeAreaView style={commonStyles.screen}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.red}
            colors={[COLORS.red]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.tag}>GLOBAL INVENTORY</Text>
            <Text style={styles.title}>Blood Reserves</Text>
          </View>
          <View style={styles.totalBadge}>
            <Ionicons name="water" size={16} color={COLORS.red} />
            <Text style={styles.totalUnitsText}>{totalUnits} Units</Text>
          </View>
        </View>

        {/* Facility Selector */}
        <Text style={commonStyles.label}>SELECT FACILITY</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.facilityScroller}
          contentContainerStyle={styles.facilityContent}
        >
          <TouchableOpacity
            style={[
              styles.facilityChip,
              selectedHospitalId === 'ALL' && styles.facilityChipActive,
            ]}
            onPress={() => setSelectedHospitalId('ALL')}
          >
            <Ionicons
              name="globe-outline"
              size={16}
              color={selectedHospitalId === 'ALL' ? '#fff' : COLORS.textMuted}
            />
            <Text
              style={[
                styles.facilityText,
                selectedHospitalId === 'ALL' && styles.facilityTextActive,
              ]}
            >
              All Sector ({hospitals.length})
            </Text>
          </TouchableOpacity>

          {hospitals.map(h => (
            <TouchableOpacity
              key={h.id}
              style={[
                styles.facilityChip,
                selectedHospitalId === h.id && styles.facilityChipActive,
              ]}
              onPress={() => setSelectedHospitalId(h.id)}
            >
              <Ionicons
                name="business"
                size={16}
                color={selectedHospitalId === h.id ? '#fff' : COLORS.textMuted}
              />
              <Text
                style={[
                  styles.facilityText,
                  selectedHospitalId === h.id && styles.facilityTextActive,
                ]}
                numberOfLines={1}
              >
                {h.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Facility Info Card */}
        {currentHospital && (
          <View style={styles.hospitalCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.hospitalCardName}>{currentHospital.name}</Text>
              <Text style={styles.hospitalCardSub}>
                📍 {currentHospital.address || currentHospital.city || 'Sector Hub'}
              </Text>
              {currentHospital.contact_phone && (
                <TouchableOpacity
                  style={styles.phoneLink}
                  onPress={() => Linking.openURL(`tel:${currentHospital.contact_phone}`)}
                >
                  <Ionicons name="call-outline" size={12} color={COLORS.blue} />
                  <Text style={styles.phoneLinkText}>
                    {currentHospital.contact_phone}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity
              style={styles.restockActionBtn}
              onPress={() => setRestockModalVisible(true)}
            >
              <Ionicons name="add-circle" size={16} color="#fff" />
              <Text style={styles.restockActionText}>RESTOCK</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 8-Group Stock Grid */}
        <Text style={[commonStyles.label, { marginTop: 12 }]}>
          INVENTORY BREAKDOWN
        </Text>
        {loading ? (
          <ActivityIndicator color={COLORS.red} size="large" style={{ marginTop: 24 }} />
        ) : (
          <View style={styles.stockGrid}>
            {BLOOD_GROUPS.map(bg => {
              const count = currentStock[bg] || 0;
              const status = getStockStatus(count);
              const groupColor = BLOOD_COLORS[bg] || COLORS.red;

              return (
                <View key={bg} style={styles.stockCard}>
                  {/* Top Bar with Blood Group & Status */}
                  <View style={styles.stockCardTop}>
                    <View
                      style={[
                        styles.bloodPill,
                        { backgroundColor: `${groupColor}22`, borderColor: groupColor },
                      ]}
                    >
                      <Text style={[styles.bloodPillText, { color: groupColor }]}>
                        {bg}
                      </Text>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: status.bg }]}>
                      <Text style={[styles.statusBadgeText, { color: status.color }]}>
                        {status.label}
                      </Text>
                    </View>
                  </View>

                  {/* Big Number */}
                  <View style={styles.stockCountRow}>
                    <Text style={styles.stockNumber}>{count}</Text>
                    <Text style={styles.stockUnitLabel}>Units</Text>
                  </View>

                  {/* Progress Meter Bar */}
                  <View style={styles.meterTrack}>
                    <View
                      style={[
                        styles.meterFill,
                        {
                          width: `${Math.min(100, (count / 15) * 100)}%`,
                          backgroundColor: status.color,
                        },
                      ]}
                    />
                  </View>

                  {/* Actions: + / - quick buttons or Dispatch Emergency */}
                  <View style={styles.cardActionsRow}>
                    {selectedHospitalId !== 'ALL' ? (
                      <View style={styles.stepperMini}>
                        <TouchableOpacity
                          style={styles.stepperMiniBtn}
                          onPress={() => handleQuickStockChange(bg, -1)}
                        >
                          <Text style={styles.stepperMiniText}>-</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.stepperMiniBtn}
                          onPress={() => handleQuickStockChange(bg, 1)}
                        >
                          <Text style={styles.stepperMiniText}>+</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View style={{ flex: 1 }} />
                    )}

                    {count <= 3 && (
                      <TouchableOpacity
                        style={styles.emergencyChipBtn}
                        onPress={() => handleTriggerEmergency(bg)}
                      >
                        <Ionicons name="megaphone" size={11} color={COLORS.red} />
                        <Text style={styles.emergencyChipText}>ORDER</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* Global Broadcast Trigger Button */}
        <TouchableOpacity
          style={[commonStyles.bigButton, { marginTop: 24, gap: 10, flexDirection: 'row' }]}
          onPress={() => navigation.navigate('Request')}
          activeOpacity={0.85}
        >
          <Ionicons name="pulse" size={20} color="#fff" />
          <Text style={commonStyles.bigButtonText}>DISPATCH EMERGENCY BROADCAST</Text>
        </TouchableOpacity>

        {/* Restock Modal */}
        <Modal
          visible={restockModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setRestockModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Facility Restock</Text>
                <TouchableOpacity onPress={() => setRestockModalVisible(false)}>
                  <Ionicons name="close" size={22} color={COLORS.textMuted} />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalSub}>
                Adding stock units to {currentHospital?.name}
              </Text>

              <Text style={styles.modalLabel}>Blood Group</Text>
              <View style={styles.chipRow}>
                {BLOOD_GROUPS.map(bg => (
                  <TouchableOpacity
                    key={bg}
                    style={[
                      styles.modalChip,
                      targetGroup === bg && styles.modalChipActive,
                    ]}
                    onPress={() => setTargetGroup(bg)}
                  >
                    <Text
                      style={[
                        styles.modalChipText,
                        targetGroup === bg && { color: COLORS.red },
                      ]}
                    >
                      {bg}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.modalLabel}>Units to Add</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="number-pad"
                value={targetUnits}
                onChangeText={setTargetUnits}
                placeholder="e.g. 5"
                placeholderTextColor={COLORS.textMuted}
              />

              <TouchableOpacity
                style={styles.modalConfirmBtn}
                onPress={handleExecuteRestock}
                disabled={restockSubmitting}
              >
                {restockSubmitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.modalConfirmText}>CONFIRM RESTOCK</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 18, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  tag: { fontSize: 11, fontWeight: '800', color: COLORS.textMuted, letterSpacing: 1.5 },
  title: { fontSize: 24, fontWeight: '900', color: COLORS.textPrimary, marginTop: 2 },
  totalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,26,60,0.3)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 6,
  },
  totalUnitsText: { color: COLORS.textPrimary, fontWeight: '800', fontSize: 13 },
  facilityScroller: { marginBottom: 16 },
  facilityContent: { gap: 8 },
  facilityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  facilityChipActive: {
    backgroundColor: COLORS.red,
    borderColor: COLORS.red,
  },
  facilityText: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
  facilityTextActive: { color: '#fff' },
  hospitalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.3)',
    marginBottom: 16,
  },
  hospitalCardName: { fontSize: 15, fontWeight: '800', color: COLORS.textPrimary },
  hospitalCardSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 3 },
  phoneLink: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  phoneLinkText: { fontSize: 11, color: COLORS.blue, fontWeight: '700' },
  restockActionBtn: {
    backgroundColor: COLORS.blue,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  restockActionText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  stockGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 8,
  },
  stockCard: {
    width: '48%',
    backgroundColor: COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  stockCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  bloodPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  bloodPillText: { fontSize: 13, fontWeight: '900', fontFamily: 'monospace' },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusBadgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  stockCountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    marginVertical: 4,
  },
  stockNumber: {
    fontSize: 28,
    fontWeight: '900',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  stockUnitLabel: { fontSize: 12, color: COLORS.textMuted, fontWeight: '600' },
  meterTrack: {
    height: 4,
    backgroundColor: COLORS.input,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 4,
    marginBottom: 10,
  },
  meterFill: { height: '100%', borderRadius: 2 },
  cardActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stepperMini: {
    flexDirection: 'row',
    backgroundColor: COLORS.input,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  stepperMiniBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperMiniText: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '800' },
  emergencyChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255,26,60,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,26,60,0.3)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  emergencyChipText: { color: COLORS.red, fontSize: 9, fontWeight: '800' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 22,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.textPrimary },
  modalSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 4, marginBottom: 16 },
  modalLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 },
  modalChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.input,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modalChipActive: { borderColor: COLORS.red, backgroundColor: 'rgba(255,26,60,0.1)' },
  modalChipText: { color: COLORS.textSecondary, fontWeight: '700', fontSize: 12 },
  modalInput: {
    backgroundColor: COLORS.input,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.textPrimary,
    fontSize: 16,
    padding: 12,
    marginBottom: 20,
  },
  modalConfirmBtn: {
    backgroundColor: COLORS.red,
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
  },
  modalConfirmText: { color: '#fff', fontSize: 14, fontWeight: '800', letterSpacing: 0.5 },
});
