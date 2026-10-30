import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { COLORS, commonStyles } from '../theme';

const INITIAL_MESSAGE = {
  id: 'init-1',
  sender: 'bot',
  text: 'Redplus AI ChatBot Online. Real-time emergency response assistant ready. How can I assist you with blood orders, hospital stock, donor tracking, or system status?',
  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
};

const SUGGESTIONS = [
  'Check O+ blood stock',
  'List sector hospitals',
  'Check donor eligibility',
  'Blood compatibility matrix',
  'Trigger emergency order',
  'Help',
];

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

export default function AIAssistantScreen({ navigation }) {
  const { user, donor } = useApp();
  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollViewRef = useRef(null);

  useEffect(() => {
    scrollViewRef.current?.scrollToEnd({ animated: true });
  }, [messages]);

  async function processCommand(rawText) {
    const text = rawText.trim().toLowerCase();
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // 1. Help
    if (text === 'help' || text === 'commands' || text.includes('what can you do')) {
      return {
        id: Date.now().toString(),
        sender: 'bot',
        text: `🩸 Available RedPulse Operations Commands:\n\n• "stock [bloodGroup]" — Check real-time inventory (e.g. "stock O+")\n• "hospitals" — List sector hospitals & contacts\n• "eligibility" — Check your donation eligibility\n• "compatibility [bloodGroup]" — View compatible blood groups\n• "order [bloodGroup]" — Trigger an emergency blood request\n• "status" — System telemetry & network health`,
        timestamp: now,
      };
    }

    // 2. Stock Lookup
    if (text.includes('stock') || text.includes('inventory') || text.includes('reserve')) {
      try {
        const hospitals = await api.getHospitals();
        const bloodMatch = rawText.match(/\b(A\+|A-|B\+|B-|AB\+|AB-|O\+|O-)\b/i);
        const bg = bloodMatch ? bloodMatch[1].toUpperCase() : null;

        if (bg) {
          const totalUnits = hospitals.reduce((sum, h) => sum + (h.blood_stock?.[bg] || 0), 0);
          const breakdown = hospitals
            .map(h => `• ${h.name}: ${h.blood_stock?.[bg] || 0} units`)
            .join('\n');
          return {
            id: Date.now().toString(),
            sender: 'bot',
            text: `🩸 ${bg} Blood Stock Report:\n\nTotal Network Units: ${totalUnits}\n\nFacility Breakdown:\n${breakdown}\n\n${totalUnits <= 3 ? '⚠️ Stock is critically low. Consider dispatching an emergency broadcast.' : '✅ Sufficient stock available.'}`,
            timestamp: now,
          };
        } else {
          const totalUnits = hospitals.reduce((sum, h) => {
            const hSum = Object.values(h.blood_stock || {}).reduce((s, u) => s + (Number(u) || 0), 0);
            return sum + hSum;
          }, 0);
          return {
            id: Date.now().toString(),
            sender: 'bot',
            text: `🏥 Sector Blood Bank Overview:\n\n• Facilities Active: ${hospitals.length}\n• Total Units in Reserve: ${totalUnits}\n\nTo inspect a specific blood group, type e.g. "stock O+" or tap the Stock tab.`,
            timestamp: now,
          };
        }
      } catch (err) {
        return {
          id: Date.now().toString(),
          sender: 'bot',
          text: `⚠️ Unable to query live blood stock: ${err.message}`,
          timestamp: now,
        };
      }
    }

    // 3. Hospitals list
    if (text.includes('hospital') || text.includes('facility') || text.includes('facilities')) {
      try {
        const hospitals = await api.getHospitals();
        const list = hospitals
          .map(h => `🏥 ${h.name}\n📍 ${h.address || h.city || 'Sector Hub'}\n📞 ${h.contact_phone || 'N/A'}`)
          .join('\n\n');
        return {
          id: Date.now().toString(),
          sender: 'bot',
          text: `Registered Sector Hospitals (${hospitals.length}):\n\n${list}`,
          timestamp: now,
        };
      } catch (err) {
        return {
          id: Date.now().toString(),
          sender: 'bot',
          text: `⚠️ Unable to load hospitals: ${err.message}`,
          timestamp: now,
        };
      }
    }

    // 4. Eligibility
    if (text.includes('eligible') || text.includes('eligibility') || text.includes('can i donate')) {
      if (donor?.last_donation_date) {
        const days = Math.floor((Date.now() - new Date(donor.last_donation_date)) / (1000 * 86400));
        const eligible = days >= 90;
        return {
          id: Date.now().toString(),
          sender: 'bot',
          text: eligible
            ? `✅ You are ELIGIBLE to donate! It has been ${days} days since your last donation (90-day minimum requirement satisfied).`
            : `⏳ Not yet eligible. You donated ${days} days ago. ${90 - days} days remaining until your next safe donation window.`,
          timestamp: now,
        };
      } else {
        return {
          id: Date.now().toString(),
          sender: 'bot',
          text: `✅ ELIGIBLE: No previous donation recorded in system. You are ready to deploy for your first life-saving match!`,
          timestamp: now,
        };
      }
    }

    // 5. Compatibility
    if (text.includes('compatib') || text.includes('match') || text.includes('type')) {
      const match = rawText.match(/\b(A\+|A-|B\+|B-|AB\+|AB-|O\+|O-)\b/i);
      const bg = match ? match[1].toUpperCase() : donor?.blood_group || 'O+';
      const receivers = COMPATIBILITY[bg] || [];
      return {
        id: Date.now().toString(),
        sender: 'bot',
        text: `🧬 Blood Compatibility for ${bg}:\n\nAs a ${bg} donor, you can safely donate to recipients with blood types:\n${receivers.map(r => `• ${r}`).join('\n')}\n\nUniversal Red Cell Donor: O-\nUniversal Plasma Donor: AB+`,
        timestamp: now,
      };
    }

    // 6. Emergency order
    if (text.includes('order') || text.includes('emergency') || text.includes('request blood')) {
      const match = rawText.match(/\b(A\+|A-|B\+|B-|AB\+|AB-|O\+|O-)\b/i);
      const bg = match ? match[1].toUpperCase() : 'O+';
      navigation.navigate('Request', { prefillBloodGroup: bg });
      return {
        id: Date.now().toString(),
        sender: 'bot',
        text: `🚨 Navigating to Emergency Broadcast screen with blood group ${bg} preselected. Configure patient urgency and dispatch immediate signals.`,
        timestamp: now,
      };
    }

    // 7. Status / Telemetry
    if (text.includes('status') || text.includes('ping') || text.includes('health')) {
      return {
        id: Date.now().toString(),
        sender: 'bot',
        text: `📡 System Telemetry Status:\n\n• Core API: ONLINE\n• Operator: ${user?.name || 'Unit'}\n• Role: ${user?.role || 'DONOR'}\n• Blood Group: ${donor?.blood_group || 'Registered'}\n• AI Score: ${donor?.ai_score ? Math.round(donor.ai_score * 100) + '%' : 'Calculated'}\n• Transmitter: ${donor?.status === 'ACTIVE' ? 'ACTIVE 🟢' : 'OFFLINE ⚪'}`,
        timestamp: now,
      };
    }

    // Fallback AI response
    return {
      id: Date.now().toString(),
      sender: 'bot',
      text: `Redplus AI received: "${rawText}".\n\nI can check live blood stock across sector facilities, calculate donor eligibility, inspect compatibility matrices, or dispatch emergency requests.\n\nType "help" to view full command options.`,
      timestamp: now,
    };
  }

  async function handleSend(textToSend) {
    const text = textToSend || input;
    if (!text.trim() || loading) return;

    const userMsg = {
      id: Date.now().toString(),
      sender: 'user',
      text: text.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const botResponse = await processCommand(text);
      setMessages(prev => [...prev, botResponse]);
    } catch (err) {
      setMessages(prev => [
        ...prev,
        {
          id: Date.now().toString(),
          sender: 'bot',
          text: `⚠️ An error occurred processing command: ${err.message}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={commonStyles.screen}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.botIcon}>
              <Ionicons name="chatbox-ellipses" size={20} color={COLORS.red} />
            </View>
            <View>
              <Text style={styles.headerTitle}>Redplus AI ChatBot</Text>
              <View style={styles.statusRow}>
                <View style={styles.onlineDot} />
                <Text style={styles.statusText}>Tactical Assistant Online</Text>
              </View>
            </View>
          </View>
          <TouchableOpacity
            style={styles.helpBtn}
            onPress={() => handleSend('help')}
          >
            <Ionicons name="help-circle-outline" size={20} color={COLORS.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Suggestion Chips */}
        <View style={styles.suggestionsWrapper}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestionRow}>
            {SUGGESTIONS.map(s => (
              <TouchableOpacity
                key={s}
                style={styles.suggestionChip}
                onPress={() => handleSend(s)}
              >
                <Text style={styles.suggestionText}>{s}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Chat Messages */}
        <ScrollView
          ref={scrollViewRef}
          style={styles.messagesContainer}
          contentContainerStyle={styles.messagesContent}
          showsVerticalScrollIndicator={false}
        >
          {messages.map(m => (
            <View
              key={m.id}
              style={[
                styles.messageRow,
                m.sender === 'user' ? styles.messageRowUser : styles.messageRowBot,
              ]}
            >
              {m.sender === 'bot' && (
                <View style={styles.avatarBot}>
                  <Ionicons name="pulse" size={14} color={COLORS.red} />
                </View>
              )}
              <View
                style={[
                  styles.messageBubble,
                  m.sender === 'user' ? styles.bubbleUser : styles.bubbleBot,
                ]}
              >
                <Text
                  style={[
                    styles.messageText,
                    m.sender === 'user' ? styles.messageTextUser : styles.messageTextBot,
                  ]}
                >
                  {m.text}
                </Text>
                <Text style={styles.messageTime}>{m.timestamp}</Text>
              </View>
            </View>
          ))}

          {loading && (
            <View style={[styles.messageRow, styles.messageRowBot]}>
              <View style={styles.avatarBot}>
                <Ionicons name="pulse" size={14} color={COLORS.red} />
              </View>
              <View style={[styles.messageBubble, styles.bubbleBot, { paddingVertical: 12 }]}>
                <ActivityIndicator color={COLORS.red} size="small" />
              </View>
            </View>
          )}
        </ScrollView>

        {/* Input Footer */}
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Ask Redplus AI or enter command..."
            placeholderTextColor={COLORS.textMuted}
            onSubmitEditing={() => handleSend()}
            returnKeyType="send"
          />
          <TouchableOpacity
            style={[styles.sendBtn, !input.trim() && { opacity: 0.5 }]}
            onPress={() => handleSend()}
            disabled={!input.trim() || loading}
          >
            <Ionicons name="send" size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  botIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,26,60,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,26,60,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16, fontWeight: '800', color: COLORS.textPrimary },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  onlineDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: COLORS.green },
  statusText: { fontSize: 10, color: COLORS.textMuted, fontWeight: '700' },
  helpBtn: { padding: 4 },
  suggestionsWrapper: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  suggestionRow: { paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  suggestionChip: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  suggestionText: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '700' },
  messagesContainer: { flex: 1 },
  messagesContent: { padding: 18, gap: 14, paddingBottom: 24 },
  messageRow: { flexDirection: 'row', gap: 10, maxWidth: '85%' },
  messageRowUser: { alignSelf: 'flex-end', justifyContent: 'flex-end' },
  messageRowBot: { alignSelf: 'flex-start' },
  avatarBot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,26,60,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,26,60,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  messageBubble: { borderRadius: 16, padding: 14 },
  bubbleUser: {
    backgroundColor: COLORS.red,
    borderBottomRightRadius: 4,
  },
  bubbleBot: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomLeftRadius: 4,
  },
  messageText: { fontSize: 14, lineHeight: 20 },
  messageTextUser: { color: '#fff', fontWeight: '600' },
  messageTextBot: { color: COLORS.textPrimary, fontWeight: '500' },
  messageTime: {
    fontSize: 9,
    color: 'rgba(255,255,255,0.6)',
    alignSelf: 'flex-end',
    marginTop: 6,
  },
  inputContainer: {
    flexDirection: 'row',
    padding: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.surface,
    gap: 10,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.input,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: COLORS.textPrimary,
    fontSize: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
