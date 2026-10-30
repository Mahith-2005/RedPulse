import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { COLORS, commonStyles } from '../theme';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const URGENCIES = ['CRITICAL', 'HIGH', 'NORMAL'];
const URGENCY_COLORS = { CRITICAL: COLORS.red, HIGH: COLORS.amber, NORMAL: COLORS.green };
const URGENCY_ICONS = { CRITICAL: 'alert-circle', HIGH: 'warning', NORMAL: 'checkmark-circle' };

export default function RequestBloodScreen({ navigation, route }) {
  const { user } = useApp();
  const prefillGroup = route?.params?.prefillBloodGroup;

  const [hospitals, setHospitals] = useState([]);
  const [form, setForm] = useState({
    bloodGroup: prefillGroup || 'O+',
    urgency: 'CRITICAL',
    hospitalId: '',
    unitsNeeded: 1,
    patientName: '',
    patientPhone: '',
    notes: '',
  });
  const [loading, setLoading] = useState(false);
  const [fetchingHospitals, setFetchingHospitals] = useState(true);
  const [success, setSuccess] = useState(false);
  const [createdRequestId, setCreatedRequestId] = useState(null);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    if (prefillGroup) {
      set('bloodGroup', prefillGroup);
    }
  }, [prefillGroup]);

  useEffect(() => {
    api.getHospitals()
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
          setHospitals(data);
          set('hospitalId', data[0].id);
        }
      })
      .catch(err => {
        console.warn('Failed to load hospitals:', err.message);
      })
      .finally(() => setFetchingHospitals(false));
  }, []);

  const selectedHospital = hospitals.find(x => x.id === form.hospitalId) || hospitals[0];
  const targetHospitalStock = selectedHospital?.blood_stock?.[form.bloodGroup] || 0;

  async function handleSubmit() {
    if (!form.hospitalId) {
      Alert.alert('Required', 'Please select a receiving hospital.');
      return;
    }

    setLoading(true);
    try {
      const h = selectedHospital;
      const res = await api.createRequest({
        hospitalId: form.hospitalId,
        bloodGroup: form.bloodGroup,
        urgency: form.urgency,
        lat: h?.lat ? parseFloat(h.lat) : 19.0760,
        lng: h?.lng ? parseFloat(h.lng) : 72.8777,
        unitsNeeded: parseInt(form.unitsNeeded, 10) || 1,
        patientName: form.patientName.trim() || undefined,
        patientPhone: form.patientPhone.trim() || undefined,
        notes: form.notes.trim() || undefined,
      });

      setCreatedRequestId(res?.id || res?.requestId || null);
      setSuccess(true);
    } catch (e) {
      Alert.alert('Broadcast Error', e.message || 'Could not send emergency request.');
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <SafeAreaView style={commonStyles.screen}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          <View style={styles.radarContainer}>
            <View style={styles.radarRing1} />
            <View style={styles.radarRing2} />
            <Ionicons name="radio-outline" size={60} color={COLORS.red} />
          </View>
          <Text
            style={{
              fontSize: 24,
              fontWeight: '900',
              color: COLORS.textPrimary,
              textAlign: 'center',
              marginBottom: 8,
              marginTop: 24,
            }}
          >
            Emergency Signal Broadcasted
          </Text>
          <Text
            style={{
              fontSize: 14,
              color: COLORS.textSecondary,
              textAlign: 'center',
              marginBottom: 24,
            }}
          >
            Matching AI engine is dispatching alerts to eligible donors within sector range.
          </Text>

          <View style={styles.successCard}>
            <Text style={{ color: COLORS.textSecondary, fontSize: 12 }}>Target Group</Text>
            <Text style={{ color: COLORS.red, fontSize: 36, fontWeight: '900', fontFamily: 'monospace' }}>
              {form.bloodGroup}
            </Text>
            <Text style={{ color: COLORS.textSecondary, fontSize: 13, marginTop: 8 }}>
              {form.unitsNeeded} UNIT(S) • {form.urgency}
            </Text>
            <Text style={{ color: COLORS.textMuted, fontSize: 11, marginTop: 4 }}>
              Hospital: {selectedHospital?.name}
            </Text>
          </View>

          <View style={{ width: '100%', gap: 10, marginTop: 24 }}>
            {createdRequestId && (
              <TouchableOpacity
                style={commonStyles.bigButton}
                onPress={() => {
                  setSuccess(false);
                  navigation.navigate('Tracking', { requestId: createdRequestId });
                }}
              >
                <Text style={commonStyles.bigButtonText}>TRACK LIVE INTERCEPTION</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.anotherBtn}
              onPress={() => {
                setSuccess(false);
                setForm(f => ({ ...f, notes: '', patientName: '', patientPhone: '' }));
              }}
            >
              <Text style={styles.anotherBtnText}>Send Another Request</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={commonStyles.screen}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Text style={styles.screenTitle}>Emergency Request</Text>
        <Text style={styles.screenSub}>
          Real-time donor mobilization & sector blood supply routing
        </Text>

        {/* Blood Group Selector */}
        <Text style={commonStyles.label}>Blood Group Required</Text>
        <View style={styles.chipRow}>
          {BLOOD_GROUPS.map(bg => (
            <TouchableOpacity
              key={bg}
              style={[styles.chip, form.bloodGroup === bg && styles.chipSelected]}
              onPress={() => set('bloodGroup', bg)}
            >
              <Text style={[styles.chipText, form.bloodGroup === bg && { color: COLORS.red }]}>
                {bg}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Urgency Selector */}
        <Text style={[commonStyles.label, { marginTop: 4 }]}>Urgency Priority</Text>
        <View style={styles.urgencyRow}>
          {URGENCIES.map(u => (
            <TouchableOpacity
              key={u}
              style={[
                styles.urgencyChip,
                form.urgency === u && {
                  borderColor: URGENCY_COLORS[u],
                  backgroundColor: `${URGENCY_COLORS[u]}18`,
                },
              ]}
              onPress={() => set('urgency', u)}
            >
              <Ionicons
                name={URGENCY_ICONS[u]}
                size={20}
                color={form.urgency === u ? URGENCY_COLORS[u] : COLORS.textMuted}
              />
              <Text
                style={[
                  styles.urgencyChipText,
                  form.urgency === u && { color: URGENCY_COLORS[u] },
                ]}
              >
                {u}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Hospital Selector */}
        <Text style={[commonStyles.label, { marginTop: 4 }]}>Receiving Hospital</Text>
        {fetchingHospitals ? (
          <ActivityIndicator color={COLORS.red} style={{ marginVertical: 20 }} />
        ) : hospitals.length === 0 ? (
          <Text style={{ color: COLORS.textMuted, marginVertical: 10 }}>No hospitals registered</Text>
        ) : (
          hospitals.map(h => (
            <TouchableOpacity
              key={h.id}
              style={[
                styles.hospitalChip,
                form.hospitalId === h.id && styles.hospitalChipSelected,
              ]}
              onPress={() => set('hospitalId', h.id)}
            >
              <Ionicons
                name="business"
                size={20}
                color={form.hospitalId === h.id ? COLORS.blue : COLORS.textMuted}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.hospitalName,
                    form.hospitalId === h.id && { color: COLORS.textPrimary },
                  ]}
                >
                  {h.name}
                </Text>
                <Text style={styles.hospitalStockSub}>
                  Stock of {form.bloodGroup}:{' '}
                  <Text style={{ color: targetHospitalStock > 0 ? COLORS.green : COLORS.red, fontWeight: '700' }}>
                    {targetHospitalStock} units
                  </Text>
                </Text>
              </View>
            </TouchableOpacity>
          ))
        )}

        {/* Units Needed */}
        <Text style={[commonStyles.label, { marginTop: 12 }]}>Units Needed</Text>
        <View style={styles.stepper}>
          <TouchableOpacity
            style={styles.stepperBtn}
            onPress={() => set('unitsNeeded', Math.max(1, form.unitsNeeded - 1))}
          >
            <Text style={styles.stepperBtnText}>-</Text>
          </TouchableOpacity>
          <View style={styles.stepperVal}>
            <Text style={styles.stepperValText}>{form.unitsNeeded}</Text>
          </View>
          <TouchableOpacity
            style={styles.stepperBtn}
            onPress={() => set('unitsNeeded', Math.min(10, form.unitsNeeded + 1))}
          >
            <Text style={styles.stepperBtnText}>+</Text>
          </TouchableOpacity>
        </View>

        {/* Patient Details (Optional) */}
        <Text style={[commonStyles.label, { marginTop: 12 }]}>Patient Name (Optional)</Text>
        <TextInput
          style={styles.input}
          value={form.patientName}
          onChangeText={v => set('patientName', v)}
          placeholder="e.g. Ramesh Kumar"
          placeholderTextColor={COLORS.textMuted}
        />

        <Text style={[commonStyles.label, { marginTop: 8 }]}>Patient / Attendant Phone</Text>
        <TextInput
          style={styles.input}
          value={form.patientPhone}
          onChangeText={v => set('patientPhone', v)}
          placeholder="+91-XXXXXXXXXX"
          placeholderTextColor={COLORS.textMuted}
          keyboardType="phone-pad"
        />

        {/* Notes */}
        <Text style={[commonStyles.label, { marginTop: 8 }]}>Clinical Notes</Text>
        <TextInput
          style={[styles.input, { height: 70, textAlignVertical: 'top' }]}
          value={form.notes}
          onChangeText={v => set('notes', v)}
          placeholder="Emergency ward, ICU bed, cross-match status..."
          placeholderTextColor={COLORS.textMuted}
          multiline
        />

        {/* Submit */}
        <TouchableOpacity
          style={[commonStyles.bigButton, { marginTop: 20 }]}
          onPress={handleSubmit}
          disabled={loading}
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Ionicons name="megaphone" size={20} color="#fff" />
              <Text style={commonStyles.bigButtonText}>TRIGGER EMERGENCY BROADCAST</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screenTitle: { fontSize: 26, fontWeight: '900', color: COLORS.textPrimary, marginBottom: 4 },
  screenSub: { fontSize: 13, color: COLORS.textSecondary, marginBottom: 20 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipSelected: { borderColor: COLORS.red, backgroundColor: COLORS.redSubtle },
  chipText: {
    fontWeight: '700',
    fontSize: 14,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  urgencyRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  urgencyChip: {
    flex: 1,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    alignItems: 'center',
    gap: 4,
  },
  urgencyChipText: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted, letterSpacing: 0.5 },
  hospitalChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    marginBottom: 8,
  },
  hospitalChipSelected: { borderColor: COLORS.blue, backgroundColor: 'rgba(59,130,246,0.08)' },
  hospitalName: { fontSize: 14, fontWeight: '700', color: COLORS.textSecondary },
  hospitalStockSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  input: {
    backgroundColor: COLORS.input,
    borderRadius: 10,
    padding: 12,
    color: COLORS.textPrimary,
    fontSize: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 4,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.input,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  stepperBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: COLORS.card,
    borderRightWidth: 1,
    borderLeftWidth: 1,
    borderColor: COLORS.border,
  },
  stepperBtnText: { color: COLORS.textPrimary, fontSize: 20, fontWeight: '700' },
  stepperVal: { flex: 1, alignItems: 'center' },
  stepperValText: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '800' },
  radarContainer: { width: 140, height: 140, alignItems: 'center', justifyContent: 'center' },
  radarRing1: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    borderRadius: 70,
    borderWidth: 2,
    borderColor: COLORS.red,
    opacity: 0.2,
  },
  radarRing2: {
    position: 'absolute',
    width: '70%',
    height: '70%',
    borderRadius: 49,
    borderWidth: 2,
    borderColor: COLORS.red,
    opacity: 0.4,
  },
  successCard: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
    width: '100%',
    alignItems: 'center',
    gap: 4,
  },
  anotherBtn: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  anotherBtnText: { color: COLORS.textMuted, fontWeight: '700', fontSize: 13 },
});
