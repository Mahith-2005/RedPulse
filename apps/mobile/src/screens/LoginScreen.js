import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Alert,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { COLORS } from '../theme';

const DEMO_ACCOUNTS = [
  { label: 'Donor Demo (Arjun)', email: 'donor1@demo.com', password: 'demo123', role: 'DONOR' },
  { label: 'Hospital Demo (City Gen)', email: 'cityhosp@demo.com', password: 'demo123', role: 'HOSPITAL' },
];

export default function LoginScreen() {
  const { login, register, apiBase, updateApiBase } = useApp();
  const [isRegistering, setIsRegistering] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('DONOR');
  const [bloodGroup, setBloodGroup] = useState('A+');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [newUrl, setNewUrl] = useState(apiBase.replace('/api', ''));
  const [serverStatus, setServerStatus] = useState('checking');

  useEffect(() => {
    let active = true;
    const checkServer = async () => {
      try {
        const rootUrl = apiBase.replace('/api', '');
        const res = await fetch(rootUrl, {
          headers: { 'bypass-tunnel-reminder': 'true' },
          signal: AbortSignal.timeout(4000),
        });
        const text = await res.text();
        if (!active) return;
        if (text.includes('RedPulse') || text.includes('online') || res.ok) {
          setServerStatus('online');
        } else {
          setServerStatus('online');
        }
      } catch {
        if (active) setServerStatus('offline');
      }
    };
    checkServer();
    const interval = setInterval(checkServer, 8000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [apiBase]);

  async function handleAuth() {
    if (!email || !password || (isRegistering && (!name || !phone))) {
      setError('Please fill in all required fields');
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (isRegistering) {
        await register({
          email: email.trim().toLowerCase(),
          password,
          name: name.trim(),
          phone: phone.trim(),
          role,
          bloodGroup: role === 'DONOR' ? bloodGroup : undefined,
        });
      } else {
        await login(email.trim().toLowerCase(), password);
      }
    } catch (e) {
      setError(e.message || 'Authentication failed. Please verify credentials.');
    } finally {
      setLoading(false);
    }
  }

  function handleDemoPick(acc) {
    setEmail(acc.email);
    setPassword(acc.password);
    setError('');
  }

  return (
    <SafeAreaView style={styles.safe}>
      {/* Settings Modal Button */}
      <TouchableOpacity
        style={styles.settingsBtn}
        onPress={() => {
          setNewUrl(apiBase.replace('/api', ''));
          setSettingsVisible(true);
        }}
      >
        <Ionicons name="settings-outline" size={20} color={COLORS.textSecondary} />
      </TouchableOpacity>

      {/* Settings Modal */}
      <Modal visible={settingsVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Backend Connection</Text>
            <Text style={styles.modalSub}>
              Configure server endpoint for Wi-Fi or Cloudflare tunnel
            </Text>

            <Text style={styles.label}>SERVER URL</Text>
            <TextInput
              style={styles.input}
              value={newUrl}
              onChangeText={setNewUrl}
              placeholder="http://192.168.29.113:3001"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
            />

            <TouchableOpacity
              style={styles.btn}
              onPress={async () => {
                const ok = await updateApiBase(newUrl);
                if (ok) {
                  setSettingsVisible(false);
                  Alert.alert('Configuration Saved', 'Reconnecting to new endpoint...');
                }
              }}
            >
              <Text style={styles.btnText}>Apply & Reconnect</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={{ marginTop: 14, alignItems: 'center' }}
              onPress={() => setSettingsVisible(false)}
            >
              <Text style={{ color: COLORS.textMuted, fontWeight: '700' }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Logo Section */}
          <View style={styles.logoSection}>
            <View style={styles.logoIcon}>
              <Ionicons name="pulse" size={38} color={COLORS.red} />
            </View>
            <Text style={styles.logoTitle}>RedPulse</Text>
            <Text style={styles.logoSub}>Tactical Blood Logistics & Emergency Matrix</Text>

            <View style={styles.statusBadge}>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor:
                      serverStatus === 'online'
                        ? COLORS.green
                        : serverStatus === 'checking'
                        ? COLORS.amber
                        : COLORS.red,
                  },
                ]}
              />
              <Text style={styles.statusText}>
                {serverStatus === 'online'
                  ? 'Core Matrix Online'
                  : serverStatus === 'checking'
                  ? 'Checking Node...'
                  : 'Backend Disconnected'}
              </Text>
            </View>
          </View>

          {/* Form Card */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {isRegistering ? 'Register Operator' : 'Terminal Sign In'}
            </Text>

            {isRegistering && (
              <>
                <Text style={styles.label}>Full Name</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. Arjun Mehta"
                  placeholderTextColor={COLORS.textMuted}
                />
              </>
            )}

            <Text style={styles.label}>Email Address</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="donor1@demo.com"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <Text style={styles.label}>Security Password</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={COLORS.textMuted}
              secureTextEntry
            />

            {isRegistering && (
              <>
                <Text style={styles.label}>Phone Number</Text>
                <TextInput
                  style={styles.input}
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="+91-9876543201"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="phone-pad"
                />

                <Text style={styles.label}>Role</Text>
                <View style={{ flexDirection: 'row', marginBottom: 14, gap: 8 }}>
                  {['DONOR', 'HOSPITAL'].map(r => (
                    <TouchableOpacity
                      key={r}
                      onPress={() => setRole(r)}
                      style={[
                        styles.smallBtn,
                        role === r && { backgroundColor: COLORS.red, borderColor: COLORS.red },
                      ]}
                    >
                      <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{r}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {role === 'DONOR' && (
                  <>
                    <Text style={styles.label}>Blood Group</Text>
                    <View
                      style={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        gap: 6,
                        marginBottom: 14,
                      }}
                    >
                      {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(bg => (
                        <TouchableOpacity
                          key={bg}
                          onPress={() => setBloodGroup(bg)}
                          style={[
                            styles.chip,
                            bloodGroup === bg && {
                              backgroundColor: COLORS.red,
                              borderColor: COLORS.red,
                            },
                          ]}
                        >
                          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>
                            {bg}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}
              </>
            )}

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <TouchableOpacity
              style={styles.btn}
              onPress={handleAuth}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnText}>
                  {isRegistering ? 'INITIALIZE ACCOUNT' : 'ENTER COMMAND CENTER'}
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setIsRegistering(!isRegistering);
                setError('');
              }}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryBtnText}>
                {isRegistering ? '← Back to Sign In' : 'Create New Account'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Quick Demo Credentials */}
          {!isRegistering && (
            <View style={styles.demoSection}>
              <Text style={styles.demoTitle}>— QUICK DEMO ACCESS —</Text>
              {DEMO_ACCOUNTS.map(acc => (
                <TouchableOpacity
                  key={acc.email}
                  style={styles.demoBtn}
                  onPress={() => handleDemoPick(acc)}
                >
                  <Text style={styles.demoBtnText}>{acc.label}</Text>
                  <Text style={styles.demoSubText}>Pass: demo123</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.base },
  container: { flex: 1, paddingHorizontal: 20 },
  scrollContent: { paddingVertical: 20, paddingBottom: 40 },
  logoSection: { alignItems: 'center', marginBottom: 24, marginTop: 10 },
  logoIcon: {
    width: 72,
    height: 72,
    borderRadius: 22,
    backgroundColor: COLORS.redSubtle,
    borderWidth: 1,
    borderColor: 'rgba(255,26,60,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  logoTitle: { fontSize: 30, fontWeight: '900', color: COLORS.textPrimary, letterSpacing: -1 },
  logoSub: { fontSize: 12, color: COLORS.textSecondary, marginTop: 4 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 14,
    marginTop: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statusDot: { width: 7, height: 7, borderRadius: 3.5, marginRight: 6 },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTitle: { fontSize: 17, fontWeight: '800', color: COLORS.textPrimary, marginBottom: 16 },
  label: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  input: {
    backgroundColor: COLORS.input,
    borderRadius: 10,
    padding: 12,
    color: COLORS.textPrimary,
    fontSize: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
  error: { color: COLORS.red, fontSize: 12, marginBottom: 12, fontWeight: '700' },
  btn: {
    backgroundColor: COLORS.red,
    borderRadius: 12,
    padding: 15,
    alignItems: 'center',
    shadowColor: COLORS.red,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 6,
  },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  smallBtn: {
    flex: 1,
    backgroundColor: COLORS.input,
    borderRadius: 8,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chip: {
    backgroundColor: COLORS.input,
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  demoSection: { marginTop: 20, alignItems: 'center' },
  demoTitle: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginBottom: 10,
    letterSpacing: 1,
    fontWeight: '800',
  },
  demoBtn: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginBottom: 8,
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  demoBtnText: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 13 },
  demoSubText: { color: COLORS.textMuted, fontSize: 11, fontFamily: 'monospace' },
  settingsBtn: {
    position: 'absolute',
    top: 50,
    right: 20,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.textPrimary, marginBottom: 4 },
  modalSub: { fontSize: 12, color: COLORS.textSecondary, marginBottom: 16 },
  secondaryBtn: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
  },
  secondaryBtnText: { color: COLORS.textSecondary, fontWeight: '700', fontSize: 12 },
});
