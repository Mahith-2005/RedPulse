import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../lib.js'; // Direct API authority

export default function AiAdvisor({ 
  user, 
  hospitals = [], 
  donors = [], 
  requests = [], 
  onTriggerOrder, 
  onOrderCreated, 
  onCancelLatest,
  onNavigate,
  onOpenModal 
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    { 
      id: 1, 
      text: "RedPulse Emergency Operations Desk Online. Central emergency response assistant ready. How can I assist you with blood orders, hospital stock, donor tracking, or platform navigation?", 
      sender: 'ai' 
    }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [displayedText, setDisplayedText] = useState('');
  const chatRef = useRef(null);

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages, isTyping, displayedText]);

  const executeAutonomousCommand = async (actionData) => {
    if (!user || !user.id) {
        streamText("Command Failure: Auth Signature invalid. RedPulse requires a verified hospital sector to modulate database telemetry.");
        return;
    }

    try {
        const units = actionData.unitsNeeded || 1;
        const targetHospitalId = actionData.hospitalId || user.id;
        const result = await api.createRequest({
            hospitalId: targetHospitalId, 
            hospitalName: actionData.hospitalName,
            hospitalAddress: actionData.hospitalAddress,
            bloodGroup: actionData.bloodGroup,
            urgency: actionData.urgency || 'HIGH',
            lat: actionData.lat != null ? Number(actionData.lat) : (Number(user.lat) || 19.076),
            lng: actionData.lng != null ? Number(actionData.lng) : (Number(user.lng) || 72.8777),
            unitsNeeded: units,
            notes: actionData.notes || `Autonomous emergency requisition for ${units} unit(s) of ${actionData.bloodGroup}`
        });
        
        onOrderCreated?.(result);
        const stockFulfilledMsg = result.fulfilled_stock_units > 0 
            ? ` (${result.fulfilled_stock_units} fulfilled internally from hospital reserves, ${result.remaining_donor_units || 0} routed to sector donors)` 
            : '';
        streamText(`Autonomous Execution Success. Broadcast Hash: ${result.id.substring(0,8)}. Emergency protocols active for ${units} ${units === 1 ? 'Unit' : 'Units'} of ${actionData.bloodGroup} at ${actionData.hospitalName || 'Sector Facility'}.${stockFulfilledMsg}`);
    } catch (err) {
        streamText(`Operational Alert: Emergency broadcast injection failed. Reason: ${err.message}`);
    }
  };

  const executeCancelDirective = async () => {
    const success = await onCancelLatest?.();
    if (success) {
        streamText("Operational Directive Terminated. Active broadcast signal modulated. Facility status returned to STANDBY.");
    } else {
        streamText("Directive Modulation Failed: No active sector broadcasts identified in the session history.");
    }
  };

  const streamText = (text, action, actionData) => {
    let index = 0;
    setDisplayedText('');
    const words = text.split(' ');
    const interval = setInterval(() => {
        if (index < words.length) {
            setDisplayedText(prev => prev + (index === 0 ? '' : ' ') + words[index]);
            index++;
        } else {
            clearInterval(interval);
            setMessages(prev => [...prev, { id: Date.now(), text, sender: 'ai' }]);
            setDisplayedText('');
            setIsTyping(false);

            // Execute dynamic actions
            if (action === 'TRIGGER_ORDER_AUTONOMOUS') {
                executeAutonomousCommand(actionData);
            } else if (action === 'CANCEL_DIRECTIVE') {
                executeCancelDirective();
            } else if (action === 'TRIGGER_ORDER' || action === 'OPEN_ALERT_MODAL') {
                onTriggerOrder?.(actionData);
            } else if (action === 'NAVIGATE_PAGE' && actionData?.page) {
                onNavigate?.(actionData.page);
            }
        }
    }, 35);
  };

  // Client-Side Durable Fallback Interpreter (Ensures zero downtime)
  const clientSideFallback = (query) => {
    const upper = query.toUpperCase();
    const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
    const foundBg = bloodGroups.find(bg => upper.includes(bg)) || "O+";

    // Navigation
    if (upper.includes("DASHBOARD") || upper.includes("MAP") || upper.includes("HOME")) {
      return { response: "Navigating to Live Tracking Dashboard and Sector Map.", action: "NAVIGATE_PAGE", data: { page: "dashboard" } };
    }
    if (upper.includes("REQUEST") || upper.includes("BROADCAST")) {
      return { response: "Switching to Emergency Requests & Broadcast History.", action: "NAVIGATE_PAGE", data: { page: "requests" } };
    }
    if (upper.includes("DONOR")) {
      return { response: `Displaying active donor network. There are ${donors.length} registered donors.`, action: "NAVIGATE_PAGE", data: { page: "donors" } };
    }
    if (upper.includes("STOCK") || upper.includes("INVENTORY")) {
      return { response: "Opening Multi-Hospital Blood Stock & Inventory matrix.", action: "NAVIGATE_PAGE", data: { page: "stock" } };
    }
    if (upper.includes("PREDICT") || upper.includes("FORECAST")) {
      return { response: "Navigating to AI Demand Forecasting and Heuristic Projection.", action: "NAVIGATE_PAGE", data: { page: "predict" } };
    }

    // Cancel
    if (upper.includes("CANCEL") || upper.includes("ABORT") || upper.includes("STOP")) {
      return { response: "Operational Override detected. Terminating active broadcast...", action: "CANCEL_DIRECTIVE" };
    }

    // Modal
    if (upper.includes("MODAL") || upper.includes("ALERT FORM")) {
      return { response: `Opening Emergency Alert Modal for ${foundBg}.`, action: "TRIGGER_ORDER", data: { bloodGroup: foundBg, unitsNeeded: 1, urgency: "CRITICAL" } };
    }

    // Autonomous Order
    if (upper.includes("ORDER") || upper.includes("NEED") || upper.includes("REQUIRE") || upper.includes("SEND")) {
      const match = upper.match(/(\d+)\s*(?:UNIT|UNITS|BAG|BAGS)?/);
      const units = match ? Math.min(100, Math.max(1, parseInt(match[1]))) : 1;
      const targetHosp = hospitals.find(h => upper.includes(h.name.toUpperCase())) || hospitals[0] || user;
      return {
        response: `Autonomous Requisition confirmed: Ordering ${units} unit(s) of ${foundBg} for ${targetHosp?.name || 'facility'}.`,
        action: "TRIGGER_ORDER_AUTONOMOUS",
        data: {
          hospitalId: targetHosp?.id,
          hospitalName: targetHosp?.name,
          hospitalAddress: targetHosp?.address,
          bloodGroup: foundBg,
          unitsNeeded: units,
          urgency: upper.includes("CRITICAL") || upper.includes("EMERGENCY") ? "CRITICAL" : "HIGH"
        }
      };
    }

    // General fallback
    return {
      response: "RedPulse AI ChatBot active. I can order blood units, check multi-hospital stock, track active donors, or navigate between pages for you. Type 'help' for full command options.",
      action: null
    };
  };

  const handleSend = async (msgText) => {
    const textToSend = msgText || input;
    if (!textToSend.trim()) return;

    const userMsg = { id: Date.now(), text: textToSend, sender: 'user' };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsTyping(true);

    try {
      const res = await fetch('http://localhost:8000/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          message: textToSend, 
          hospital_id: user?.id,
          token: localStorage.getItem('rp_token'),
          hospitals_context: hospitals,
          donors_context: donors
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      streamText(data.response, data.action, data.data);
    } catch (err) {
      console.warn("[AI-CHATBOT] Fallback interpreter active:", err.message);
      const fallback = clientSideFallback(textToSend);
      streamText(fallback.response, fallback.action, fallback.data);
    }
  };

  const quickActions = [
    { label: "Order 2 Units B-", query: "Order 2 units of B- blood immediately" },
    { label: "Check All Stock", query: "Check blood stock inventory across all hospitals" },
    { label: "Find Active Donors", query: "Show active donors and nearby responders" },
    { label: "List Hospitals", query: "List registered hospitals and facilities" },
    { label: "Demand Forecast", query: "Show demand predictions and future blood needs" },
    { label: "Cancel Order", query: "Cancel my last broadcast request" },
    { label: "Available Commands", query: "Show all available commands and functions" }
  ];

  return (
    <div className="ai-advisor-container">
      <motion.button 
        className="ai-fab"
        onClick={() => setIsOpen(!isOpen)}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.92 }}
        style={{ 
          padding: 0, 
          overflow: 'hidden', 
          background: 'linear-gradient(135deg, var(--red) 0%, #991b1b 100%)', 
          border: 'none', 
          borderRadius: '50%',
          boxShadow: '0 8px 24px rgba(225, 29, 72, 0.45)',
          cursor: 'pointer',
          width: 52,
          height: 52,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#ffffff',
        }}
        title="RedPulse Emergency Operations Desk"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 18v-6a9 9 0 0 1 18 0v6"></path>
          <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"></path>
        </svg>
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <motion.div 
            className="ai-chat-window glass"
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.9 }}
          >
            <div className="ai-chat-header" style={{ borderLeft: '4px solid var(--red)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, var(--red) 0%, #991b1b 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#ffffff',
                  flexShrink: 0,
                }}>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 18v-6a9 9 0 0 1 18 0v6"></path>
                    <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"></path>
                  </svg>
                </div>
                <div>
                    <div className="ai-chat-title" style={{ fontSize: '14px', fontWeight: 700, letterSpacing: '0.2px' }}>
                        <span style={{ color: 'var(--text-primary)' }}>Red</span><span style={{ color: 'var(--red)' }}>Pulse</span> Operations Desk
                    </div>
                </div>
              </div>
              <button onClick={() => setIsOpen(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 18, cursor: 'pointer' }}>✕</button>
            </div>

            <div className="ai-chat-body" ref={chatRef}>
              {messages.map((m) => (
                <div key={m.id} className={`ai-msg-row ${m.sender}`}>
                  <div className={`ai-msg-bubble ${m.sender === 'ai' ? 'glass' : 'user-bubble'}`} style={{ whiteSpace: 'pre-line' }}>
                    {m.text}
                  </div>
                </div>
              ))}
              {isTyping && (
                <div className="ai-msg-row ai">
                  <div className="ai-msg-bubble glass typing-dots" style={{ whiteSpace: 'pre-line' }}>
                    {displayedText || (
                        <><span>.</span><span>.</span><span>.</span></>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="ai-quick-actions">
                {quickActions.map(qa => (
                    <button key={qa.label} onClick={() => handleSend(qa.query)} className="qa-chip">
                        {qa.label}
                    </button>
                ))}
            </div>

            <form className="ai-chat-footer" onSubmit={(e) => { e.preventDefault(); handleSend(); }}>
              <input 
                type="text" 
                placeholder="Ask anything or enter a command (e.g. order blood, check stock, show donors)..." 
                value={input}
                onChange={(e) => setInput(e.target.value)}
                autoFocus
                style={{ fontSize: 13 }}
              />
              <button type="submit" disabled={!input.trim()}>
                <div className="ai-send-icon">↗</div>
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
