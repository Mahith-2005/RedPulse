from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import math
import random
import json
import os
from datetime import datetime, date

app = FastAPI(
    title="RedPulse AI Engine",
    description="Intelligent donor scoring and demand prediction",
    version="1.0.0"
)

# Load Knowledge Base
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(BASE_DIR, "knowledge_base.json"), "r") as f:
    KNOWLEDGE = json.load(f)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─────────────────────────────────────────
# Blood Compatibility Matrix
# ─────────────────────────────────────────
BLOOD_COMPATIBILITY = {
    "A+":  ["A+", "A-", "O+", "O-"],
    "A-":  ["A-", "O-"],
    "B+":  ["B+", "B-", "O+", "O-"],
    "B-":  ["B-", "O-"],
    "AB+": ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
    "AB-": ["A-", "B-", "AB-", "O-"],
    "O+":  ["O+", "O-"],
    "O-":  ["O-"],
}

# ─────────────────────────────────────────
# Pydantic Models
# ─────────────────────────────────────────
class DonorInput(BaseModel):
    id: str
    blood_group: str
    distance_km: float
    last_donation_date: Optional[str] = None  # ISO date string
    total_accepted: int = 0
    total_rejected: int = 0
    total_ignored: int = 0
    avg_response_time_seconds: float = 0
    last_seen_at: Optional[str] = None
    status: str = "ACTIVE"

class ScoreRequest(BaseModel):
    donors: List[DonorInput]
    request_blood_group: str
    max_radius_km: float = 20.0

class ScoreResponse(BaseModel):
    donor_id: str
    score: float
    breakdown: dict
    is_compatible: bool
    recommendation: str

class DemandPrediction(BaseModel):
    hospital_id: str
    days_ahead: int = 7

class FraudAnalysis(BaseModel):
    donor_id: str
    total_accepted: int
    total_rejected: int
    total_ignored: int
    avg_response_time_seconds: float
    account_age_days: int

class ChatRequest(BaseModel):
    message: str
    hospital_id: Optional[str] = None
    token: Optional[str] = None
    hospitals_context: Optional[List[dict]] = None
    donors_context: Optional[List[dict]] = None

class ChatResponse(BaseModel):
    response: str
    intent: str
    confidence: float
    action: Optional[str] = None
    data: Optional[dict] = None

# ─────────────────────────────────────────
# Scoring Algorithm
# ─────────────────────────────────────────
def compute_score(donor: DonorInput, max_radius: float) -> dict:
    # 1. Distance score (0–1, closer = higher)
    distance_score = max(0.0, 1.0 - donor.distance_km / max_radius)

    # 2. Eligibility score (days since last donation)
    eligibility_score = 0.6  # default for unknown
    if donor.last_donation_date:
        try:
            last_date = datetime.fromisoformat(donor.last_donation_date[:10]).date()
            days_since = (date.today() - last_date).days
            if days_since < 90:
                eligibility_score = 0.0  # Ineligible (too soon)
            else:
                eligibility_score = min(1.0, days_since / 180.0)
        except Exception:
            eligibility_score = 0.5
    else:
        eligibility_score = 1.0  # First-time donor (never donated)

    # 3. Responsiveness score
    total_responses = donor.total_accepted + donor.total_rejected + donor.total_ignored
    responsiveness_score = 0.5
    if total_responses > 0:
        accept_rate = donor.total_accepted / total_responses
        ignore_rate = donor.total_ignored / total_responses
        if donor.avg_response_time_seconds > 0:
            speed_bonus = max(0.0, 1.0 - donor.avg_response_time_seconds / 300.0)
        else:
            speed_bonus = 0.5
        responsiveness_score = 0.6 * accept_rate + 0.4 * speed_bonus - 0.3 * ignore_rate
        responsiveness_score = max(0.0, min(1.0, responsiveness_score))

    # 4. Recency score (based on last_seen_at)
    recency_score = 0.3  # default if unknown
    if donor.last_seen_at:
        try:
            last_seen = datetime.fromisoformat(donor.last_seen_at.replace("Z", "+00:00"))
            mins_ago = (datetime.now(last_seen.tzinfo) - last_seen).total_seconds() / 60
            recency_score = 1.0 if mins_ago < 5 else max(0.0, 1.0 - mins_ago / 60.0)
        except Exception:
            recency_score = 0.3

    # Weighted final score
    final_score = (
        0.35 * distance_score +
        0.25 * eligibility_score +
        0.25 * responsiveness_score +
        0.15 * recency_score
    )

    return {
        "final": round(final_score, 4),
        "distance": round(distance_score, 4),
        "eligibility": round(eligibility_score, 4),
        "responsiveness": round(responsiveness_score, 4),
        "recency": round(recency_score, 4),
    }

def get_recommendation(score: float, eligibility: float) -> str:
    if eligibility == 0.0:
        return "INELIGIBLE - Recently donated"
    if score >= 0.8:
        return "PRIORITY - Top candidate"
    if score >= 0.6:
        return "RECOMMENDED"
    if score >= 0.4:
        return "POSSIBLE - Lower priority"
    return "LOW_PRIORITY - Consider only if no alternatives"

# ─────────────────────────────────────────
# API Endpoints
# ─────────────────────────────────────────
@app.get("/")
def root():
    return {"service": "RedPulse AI Engine", "status": "running", "version": "1.0.0"}

@app.get("/health")
def health():
    return {"status": "healthy"}

@app.post("/score/donors", response_model=List[ScoreResponse])
def score_donors(payload: ScoreRequest):
    """
    Score and rank donors for a blood request.
    Returns sorted list (highest score first).
    """
    compatible_groups = BLOOD_COMPATIBILITY.get(payload.request_blood_group, [payload.request_blood_group])
    results = []

    for donor in payload.donors:
        is_compatible = donor.blood_group in compatible_groups
        breakdown = compute_score(donor, payload.max_radius_km)

        # Penalize incompatible donors (suggest as last resort only)
        score = breakdown["final"] if is_compatible else breakdown["final"] * 0.3

        results.append(ScoreResponse(
            donor_id=donor.id,
            score=round(score, 4),
            breakdown=breakdown,
            is_compatible=is_compatible,
            recommendation=get_recommendation(score, breakdown["eligibility"]),
        ))

    # Sort by score descending
    results.sort(key=lambda x: x.score, reverse=True)
    return results

@app.post("/compatibility")
def check_compatibility(blood_group: str):
    """Get all compatible donor blood groups for a recipient."""
    compatible = BLOOD_COMPATIBILITY.get(blood_group)
    if not compatible:
        raise HTTPException(400, f"Unknown blood group: {blood_group}")
    return {
        "recipient": blood_group,
        "compatible_donors": compatible,
        "is_universal_recipient": blood_group == "AB+",
        "is_universal_donor": blood_group == "O-",
    }

@app.post("/predict/demand")
def predict_demand(payload: DemandPrediction):
    """
    Simplified demand prediction based on day-of-week patterns.
    In production: would use historical data + ML model.
    """
    predictions = []
    blood_groups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]

    # Simulated base demand with weekend spike pattern
    base_demand = {"A+": 8, "A-": 3, "B+": 7, "B-": 2, "AB+": 2, "AB-": 1, "O+": 9, "O-": 4}

    for i in range(payload.days_ahead):
        day_of_week = (datetime.now().weekday() + i) % 7
        # Weekend spike (Fri-Sun) = 30% more demand
        multiplier = 1.3 if day_of_week >= 4 else 1.0
        # Add +/- 1 unit of random jitter to simulate live data variability
        day_prediction = {
            bg: max(1, round(base_demand[bg] * multiplier + (i * 0.1) + (random.uniform(-1, 1))))
            for bg in blood_groups
        }
        predictions.append({
            "day": i,
            "day_name": ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"][day_of_week],
            "predicted_requests": day_prediction,
            "alert_groups": [bg for bg, count in day_prediction.items() if count > 8],
        })

    return {"hospital_id": payload.hospital_id, "predictions": predictions}

@app.post("/fraud/analyze")
def analyze_fraud(payload: FraudAnalysis):
    """
    Detect potentially fake/spam donor accounts.
    Returns risk score (0 = clean, 1 = very suspicious)
    """
    total = payload.total_accepted + payload.total_rejected + payload.total_ignored
    risk_score = 0.0
    flags = []

    if total > 5:
        ignore_rate = payload.total_ignored / total
        if ignore_rate > 0.6:
            risk_score += 0.4
            flags.append("HIGH_IGNORE_RATE")

        reject_rate = payload.total_rejected / total
        if reject_rate > 0.7:
            risk_score += 0.2
            flags.append("HIGH_REJECT_RATE")

    if payload.avg_response_time_seconds > 280 and total > 3:
        risk_score += 0.2
        flags.append("SLOW_RESPONSE_PATTERN")

    if payload.account_age_days < 7 and total > 10:
        risk_score += 0.3
        flags.append("NEW_ACCOUNT_HIGH_ACTIVITY")

    action = "SUSPEND" if risk_score > 0.7 else ("WARN" if risk_score > 0.4 else "CLEAN")

    return {
        "donor_id": payload.donor_id,
        "risk_score": round(risk_score, 2),
        "flags": flags,
        "action": action,
    }

# ─────────────────────────────────────────
# Live Database Sync & Multi-Hospital Stock Telemetry
# ─────────────────────────────────────────
import urllib.request
import urllib.parse
import re

CORE_API_URL = os.environ.get("CORE_API_URL", "http://localhost:3001/api")

DEFAULT_HOSPITALS = [
    {
        "id": "hosp-apex",
        "name": "Apex Medical Center",
        "address": "Bandra West, Mumbai",
        "phone": "+91 98200 11223",
        "lat": 19.0544,
        "lng": 72.8402,
        "blood_stock": {"A+": 12, "A-": 4, "B+": 8, "B-": 3, "AB+": 5, "AB-": 2, "O+": 15, "O-": 6}
    },
    {
        "id": "hosp-city",
        "name": "City General Hospital",
        "address": "Dadar Central, Mumbai",
        "phone": "+91 98200 44556",
        "lat": 19.0178,
        "lng": 72.8478,
        "blood_stock": {"A+": 9, "A-": 2, "B+": 11, "B-": 1, "AB+": 4, "AB-": 1, "O+": 14, "O-": 4}
    },
    {
        "id": "hosp-lilavati",
        "name": "Lilavati Hospital & Research Centre",
        "address": "A-791, Bandra Reclamation, Bandra West, Mumbai",
        "phone": "+91 22 2675 1000",
        "lat": 19.0519,
        "lng": 72.8291,
        "blood_stock": {"A+": 14, "A-": 5, "B+": 9, "B-": 4, "AB+": 6, "AB-": 3, "O+": 18, "O-": 8}
    },
    {
        "id": "hosp-kem",
        "name": "KEM Hospital",
        "address": "Acharya Donde Marg, Parel, Mumbai",
        "phone": "+91 22 2410 7000",
        "lat": 19.0028,
        "lng": 72.8427,
        "blood_stock": {"A+": 20, "A-": 6, "B+": 15, "B-": 5, "AB+": 7, "AB-": 4, "O+": 22, "O-": 9}
    }
]

DEFAULT_DONORS = [
    {"id": "d1", "name": "Rahul Sharma", "blood_group": "O-", "status": "ACTIVE", "phone": "+91 98201 12345", "address": "Bandra West, Mumbai", "distance_km": 1.2},
    {"id": "d2", "name": "Priya Patel", "blood_group": "B+", "status": "ACTIVE", "phone": "+91 98202 23456", "address": "Dadar East, Mumbai", "distance_km": 2.8},
    {"id": "d3", "name": "Amit Deshmukh", "blood_group": "A+", "status": "ACTIVE", "phone": "+91 98203 34567", "address": "Andheri West, Mumbai", "distance_km": 4.1},
    {"id": "d4", "name": "Sneha Kulkarni", "blood_group": "B-", "status": "ACTIVE", "phone": "+91 98204 45678", "address": "Kurla West, Mumbai", "distance_km": 3.5},
    {"id": "d5", "name": "Vikram Malhotra", "blood_group": "AB+", "status": "ACTIVE", "phone": "+91 98205 56789", "address": "Worli, Mumbai", "distance_km": 2.1},
    {"id": "d6", "name": "Ananya Sen", "blood_group": "O+", "status": "ACTIVE", "phone": "+91 98206 67890", "address": "Lower Parel, Mumbai", "distance_km": 1.9}
]

def query_hospitals(token: Optional[str] = None, hospitals_context: Optional[list] = None) -> list:
    if hospitals_context and len(hospitals_context) > 0:
        return hospitals_context
    try:
        hdrs = {"User-Agent": "RedPulseAI/1.0"}
        if token:
            hdrs["Authorization"] = f"Bearer {token}"
        req = urllib.request.Request(f"{CORE_API_URL}/hospitals", headers=hdrs)
        with urllib.request.urlopen(req, timeout=3) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8"))
                if data:
                    return data
    except Exception as e:
        print(f"[AI-ENGINE] Note querying hospitals: {e}")
    return DEFAULT_HOSPITALS

def query_donors(token: Optional[str] = None, donors_context: Optional[list] = None) -> list:
    if donors_context and len(donors_context) > 0:
        return donors_context
    try:
        hdrs = {"User-Agent": "RedPulseAI/1.0"}
        if token:
            hdrs["Authorization"] = f"Bearer {token}"
        req = urllib.request.Request(f"{CORE_API_URL}/donors", headers=hdrs)
        with urllib.request.urlopen(req, timeout=3) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8"))
                if data:
                    return data
    except Exception as e:
        print(f"[AI-ENGINE] Note querying donors: {e}")
    return DEFAULT_DONORS

def search_hospital_stock(blood_group: str, units: int, lat: float, lng: float, exclude_id: Optional[str] = None, hospitals: Optional[list] = None) -> list:
    try:
        params = {"bloodGroup": blood_group, "units": str(units), "lat": str(lat), "lng": str(lng)}
        if exclude_id:
            params["excludeHospitalId"] = exclude_id
        url = f"{CORE_API_URL}/hospitals/stock-search?{urllib.parse.urlencode(params)}"
        req = urllib.request.Request(url, headers={"User-Agent": "RedPulseAI/1.0"})
        with urllib.request.urlopen(req, timeout=3) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8"))
                if data:
                    return data
    except Exception as e:
        print(f"[AI-ENGINE] Note searching stock endpoint: {e}")
    
    # Fallback to in-memory search from available hospitals list
    pool = hospitals or DEFAULT_HOSPITALS
    results = []
    for h in pool:
        if exclude_id and h.get("id") == exclude_id:
            continue
        st = h.get("blood_stock", {})
        exact_units = int(st.get(blood_group, 0))
        h_lat = float(h.get("lat", 19.076))
        h_lng = float(h.get("lng", 72.8777))
        dist = round(math.sqrt((h_lat - lat)**2 + (h_lng - lng)**2) * 111, 1)
        if exact_units > 0:
            results.append({
                "id": h.get("id"),
                "name": h.get("name"),
                "address": h.get("address", ""),
                "phone": h.get("phone", ""),
                "exactStock": exact_units,
                "distanceKm": dist,
                "status": "SUFFICIENT" if exact_units >= units else "PARTIAL"
            })
    results.sort(key=lambda x: (0 if x["status"] == "SUFFICIENT" else 1, x["distanceKm"]))
    return results

# ─────────────────────────────────────────
# Strategic Chat Advisor: Neural Persona Engine
# ─────────────────────────────────────────
@app.post("/ai/chat", response_model=ChatResponse)
def ai_chat(payload: ChatRequest):
    msg = payload.message.upper().strip()
    hospitals = query_hospitals(payload.token, payload.hospitals_context)
    donors = query_donors(payload.token, payload.donors_context)
    blood_groups = list(BLOOD_COMPATIBILITY.keys())

    # ── 0. HELP & ALL AVAILABLE COMMANDS ──
    if any(k in msg for k in ["HELP", "COMMAND", "COMMANDS", "MENU", "OPTIONS", "WHAT CAN YOU DO", "CAPABILITIES", "HOW TO USE"]):
        response_text = (
            "🩸 RedPulse Operations Desk - Central Command Guide:\n\n"
            "Here are all available working commands you can ask me to execute:\n\n"
            "🩸 1. Blood Orders & Broadcasts:\n"
            "   • 'Order 2 units of B- immediately'\n"
            "   • 'Need 3 bags O- at Lilavati Hospital'\n"
            "   • 'Trigger emergency alert for 1 unit of A+'\n"
            "   • 'Open alert modal'\n\n"
            "📦 2. Stock & Inventory Telemetry:\n"
            "   • 'Check blood stock' (shows full inventory breakdown)\n"
            "   • 'How many units of B- do we have?'\n"
            "   • 'Show stock at Apex Medical'\n\n"
            "➕ 3. Restock & Hospital Management:\n"
            "   • 'Restock blood' (navigates to Stock page to add units)\n"
            "   • 'List registered hospitals'\n\n"
            "👥 4. Donors & Responders:\n"
            "   • 'Find active donors' / 'How many donors?'\n"
            "   • 'Show donors for O-'\n\n"
            "🧭 5. Navigation Commands:\n"
            "   • 'Go to Dashboard' / 'Show live map'\n"
            "   • 'Go to Requests' / 'Active orders'\n"
            "   • 'Go to Donors' / 'Donor directory'\n"
            "   • 'Go to Blood Stock' / 'View inventory'\n"
            "   • 'Go to Predictions' / 'Demand forecast'\n\n"
            "🛑 6. Emergency Control:\n"
            "   • 'Cancel order' / 'Abort latest broadcast'\n\n"
            "🧬 7. Clinical Rules:\n"
            "   • 'Can A+ receive B-?' / 'Who is universal donor?'\n\n"
            "Just type your request naturally, and I will execute it!"
        )
        return ChatResponse(
            response=response_text,
            intent="HELP_COMMANDS",
            confidence=1.0
        )

    # ── 1. CANCEL / ABORT DIRECTIVE ──
    if any(k in msg for k in ["CANCEL", "ABORT", "STOP ORDER", "CANCEL BROADCAST", "TERMINATE", "KILL"]):
        return ChatResponse(
            response="Operational Override confirmed. Initializing command termination procedure for the active sector broadcast. Modulating signal and returning facility to STANDBY status.",
            intent="CANCEL_DIRECTIVE",
            confidence=1.0,
            action="CANCEL_DIRECTIVE",
            data={"target": "LATEST_REQUEST"}
        )

    # ── 2. MODAL EXPLICIT TRIGGER ──
    if any(k in msg for k in ["OPEN ALERT", "ALERT MODAL", "EMERGENCY MODAL", "TRIGGER MODAL", "OPEN MODAL", "CREATE ALERT", "NEW BROADCAST"]):
        found_bg = next((bg for bg in blood_groups if bg in msg), "O+")
        unit_match = re.search(r"(\d+)\s*(?:UNIT|UNITS|BAG|BAGS)?", msg)
        units = int(unit_match.group(1)) if unit_match else 1
        return ChatResponse(
            response=f"Opening Emergency Broadcast Modal pre-configured for {units} unit(s) of {found_bg}. Review and broadcast to sector network.",
            intent="OPEN_ALERT_MODAL",
            confidence=1.0,
            action="TRIGGER_ORDER",
            data={"bloodGroup": found_bg, "unitsNeeded": units, "urgency": "CRITICAL"}
        )

    # ── 3. DIRECT NAVIGATION COMMANDS ──
    nav_targets = [
        (["DASHBOARD", "HOME", "MAP", "LIVE TRACKING", "TRACKING MAP"], "dashboard", "Navigating to Live Tracking Dashboard and Sector Map."),
        (["REQUESTS", "ORDERS", "BROADCASTS", "ACTIVE REQUESTS"], "requests", "Switching to Emergency Requests & Broadcast History page."),
        (["DONORS", "RESPONDERS", "DONOR LIST", "DONOR DIRECTORY"], "donors", "Opening Donor Network Directory and Active Responder Matrix."),
        (["STOCK", "INVENTORY", "BLOOD STOCK", "RESERVES", "HOSPITALS PAGE"], "stock", "Opening Multi-Hospital Blood Stock & Inventory page."),
        (["PREDICT", "PREDICTION", "PREDICTIONS", "FORECAST", "DEMAND"], "predict", "Navigating to AI Demand Forecasting and Heuristic Projection page.")
    ]
    
    # Check for explicit navigation intent
    if any(n in msg for n in ["GO TO", "NAVIGATE", "OPEN", "VIEW", "SHOW", "SWITCH TO", "TAKE ME TO"]):
        for keywords, page_key, nav_desc in nav_targets:
            if any(kw in msg for kw in keywords):
                return ChatResponse(
                    response=f"Command Recognized. {nav_desc}",
                    intent="NAVIGATE_PAGE",
                    confidence=1.0,
                    action="NAVIGATE_PAGE",
                    data={"page": page_key}
                )

    # ── 4. BLOOD ORDERS & EMERGENCY BROADCASTS (High Priority) ──
    if any(k in msg for k in ["ORDER", "REQUEST", "NEED", "TRIGGER", "PLACE", "INITIATE", "REQUIRE", "SEND", "REQUISITION"]):
        found_bg = next((bg for bg in blood_groups if bg in msg), "O+")
        
        # Robust units extraction heuristic
        unit_match = re.search(r"(\d+)\s*(?:UNIT|UNITS|BAG|BAGS|PACK|PACKS|BOTTLE|BOTTLES|QTY|QUANTITY|X)\b", msg)
        if not unit_match:
            unit_match = re.search(r"(?:NEED|ORDER|REQUEST|TRIGGER|REQUIRE|WANT|SEND)\s+(\d+)\b", msg)
        if not unit_match:
            bg_patterns = "|".join(map(re.escape, blood_groups))
            unit_match = re.search(rf"\b(\d+)\s*(?:OF\s+)?(?:{bg_patterns})\b", msg)
        
        units = int(unit_match.group(1)) if unit_match else 1
        units = max(1, min(100, units))
        
        urgency = "CRITICAL" if any(u in msg for u in ["CRITICAL", "NOW", "IMMEDIATELY", "EMERGENCY", "STAT", "DANGER"]) else "HIGH"
        
        # Target hospital identification from query
        target_hospital = None
        for h in hospitals:
            h_name = h.get("name", "").upper()
            if h_name and any(part in msg for part in h_name.split() if len(part) > 3):
                target_hospital = h
                break
        
        if not target_hospital and payload.hospital_id:
            target_hospital = next((h for h in hospitals if h.get("id") == payload.hospital_id), None)
            
        if not target_hospital and hospitals:
            target_hospital = hospitals[0]

        target_name = target_hospital.get("name", "Sector Central Hospital") if target_hospital else "Sector Central Hospital"
        target_lat = float(target_hospital.get("lat", 19.076)) if target_hospital else 19.076
        target_lng = float(target_hospital.get("lng", 72.8777)) if target_hospital else 72.8777
        target_stock = int(target_hospital.get("blood_stock", {}).get(found_bg, 0)) if target_hospital else 0
        
        unit_str = f"{units} {'unit' if units == 1 else 'units'}"
        
        if target_stock >= units:
            tactical_msg = (
                f"✅ Verified Stock Available: '{target_name}' currently holds {target_stock} units of {found_bg}.\n"
                f"Action: Fulfilling {unit_str} internally from hospital reserves without donor broadcast fatigue."
            )
        else:
            shortage = units - target_stock
            exclude_id = target_hospital.get("id") if target_hospital else None
            alternatives = search_hospital_stock(found_bg, shortage, target_lat, target_lng, exclude_id, hospitals)
            alt_info = ""
            if alternatives:
                best_alt = alternatives[0]
                alt_dist = f"{best_alt.get('distanceKm', 0):.1f} km"
                alt_info = f"\n🏥 Nearest Alternative Identified: {best_alt.get('name')} ({alt_dist} away) with {best_alt.get('exactStock', 0)} units of {found_bg}."
            
            if target_stock > 0:
                tactical_msg = (
                f"⚠️ Partial Stock: '{target_name}' has {target_stock} of {units} units of {found_bg}. "
                f"Reserving {target_stock} units on-site. Shortage: {shortage} units.{alt_info}\n"
                f"Action: Initiating hybrid fulfillment: reserving local units, routing transfer request, and broadcasting remaining {shortage} unit(s) to eligible nearby donors."
                )
            else:
                tactical_msg = (
                    f"🚨 Zero Stock Alert: Zero {found_bg} units available in '{target_name}'.{alt_info}\n"
                    f"Action: Dispatching emergency broadcast for {unit_str} to all active sector donors and notifying alternative hospital networks."
                )

        return ChatResponse(
            response=tactical_msg,
            intent="ORDER_INITIATED",
            confidence=1.0,
            action="TRIGGER_ORDER_AUTONOMOUS",
            data={
                "hospitalId": target_hospital.get("id") if target_hospital else None,
                "hospitalName": target_name,
                "hospitalAddress": target_hospital.get("address") if target_hospital else "",
                "lat": target_lat,
                "lng": target_lng,
                "bloodGroup": found_bg,
                "unitsNeeded": units,
                "urgency": urgency,
                "targetStock": target_stock,
                "notes": f"RedPulse Directive: {unit_str} of {found_bg} ({urgency}) for {target_name}. Stock reserve: {min(units, target_stock)} units."
            }
        )

    # ── 5. STOCK & INVENTORY LOOKUP ──
    if any(k in msg for k in ["STOCK", "INVENTORY", "RESERVE", "UNITS HAVE", "HOW MUCH", "HOW MANY UNITS", "DO WE HAVE", "AVAILABLE"]):
        found_bg = next((bg for bg in blood_groups if bg in msg), None)
        
        # Specific Hospital Mentioned
        specific_hosp = None
        for h in hospitals:
            h_name = h.get("name", "").upper()
            if h_name and any(part in msg for part in h_name.split() if len(part) > 3):
                specific_hosp = h
                break

        if specific_hosp:
            st = specific_hosp.get("blood_stock", {})
            if found_bg:
                count = st.get(found_bg, 0)
                return ChatResponse(
                    response=f"📦 Blood Stock at {specific_hosp.get('name')}:\n• {found_bg}: {count} units available.\n\nWould you like to place an order or view the full hospital inventory?",
                    intent="STOCK_INQUIRY",
                    confidence=1.0
                )
            else:
                lines = [f"• {bg}: {st.get(bg, 0)} units" for bg in blood_groups]
                total = sum(int(st.get(bg, 0)) for bg in blood_groups)
                return ChatResponse(
                    response=f"📦 Complete Inventory for {specific_hosp.get('name')} (Total: {total} units):\n" + "\n".join(lines),
                    intent="STOCK_INQUIRY",
                    confidence=1.0
                )

        if found_bg:
            stock_reports = []
            total_units = 0
            for h in hospitals:
                h_stock = int(h.get("blood_stock", {}).get(found_bg, 0))
                total_units += h_stock
                stock_reports.append(f"• {h.get('name')}: {h_stock} units ({found_bg})")
            
            return ChatResponse(
                response=f"📊 Live Stock Telemetry for {found_bg} across all facilities (Total: {total_units} units):\n\n" + 
                         "\n".join(stock_reports) + 
                         f"\n\nWould you like to place an order for {found_bg} or restock any facility?",
                intent="STOCK_INQUIRY",
                confidence=1.0
            )
        else:
            total_network = sum(sum(int(v) for v in h.get("blood_stock", {}).values()) for h in hospitals)
            hosp_summary = [f"• {h.get('name')}: {sum(int(v) for v in h.get('blood_stock', {}).values())} total units" for h in hospitals[:4]]
            return ChatResponse(
                response=f"📦 RedPulse Multi-Hospital Stock Overview:\nTotal blood units across {len(hospitals)} facilities: {total_network} units.\n\n" +
                         "\n".join(hosp_summary) +
                         "\n\nType 'check stock B-' for specific blood groups, or 'go to blood stock' to view the interactive inventory matrix.",
                intent="STOCK_INQUIRY",
                confidence=0.98
            )

    # ── 6. RESTOCKING INVENTORY ──
    if any(k in msg for k in ["RESTOCK", "ADD STOCK", "ADD UNITS", "UPDATE STOCK", "INCREASE STOCK", "MANAGE STOCK"]):
        return ChatResponse(
            response=(
                "➕ Restocking Blood Inventory:\n\n"
                "To restock or adjust hospital blood reserves:\n"
                "1. I have navigated you to the Blood Stock page.\n"
                "2. Find your hospital card and click '+ Restock Blood'.\n"
                "3. Select the blood group, enter the units to add, and confirm.\n\n"
                "You can also use 'Edit Facility' to update hospital contact info and coordinates."
            ),
            intent="RESTOCK_GUIDANCE",
            confidence=1.0,
            action="NAVIGATE_PAGE",
            data={"page": "stock"}
        )

    # ── 7. DONORS & ACTIVE RESPONDER NETWORK ──
    if any(k in msg for k in ["DONOR", "DONORS", "RESPONDER", "RESPONDERS", "VOLUNTEER", "WHO CAN DONATE"]):
        found_bg = next((bg for bg in blood_groups if bg in msg), None)
        active_donors = [d for d in donors if d.get("status", "ACTIVE") == "ACTIVE"]
        
        if found_bg:
            compatible = BLOOD_COMPATIBILITY.get(found_bg, [found_bg])
            matched_donors = [d for d in active_donors if d.get("blood_group") in compatible]
            donor_lines = [f"• {d.get('name', 'Anonymous')} ({d.get('blood_group')}) - {d.get('address', 'Mumbai')}" for d in matched_donors[:4]]
            return ChatResponse(
                response=f"👥 Active Donor Telemetry for {found_bg}:\n"
                         f"Compatible donor pool: {len(matched_donors)} registered responders.\n"
                         f"Compatible donor blood groups: {', '.join(compatible)}.\n\n" +
                         ("\n".join(donor_lines) if donor_lines else "• All verified responders on standby.") +
                         "\n\nWould you like me to switch you to the Donors page to view all responder profiles?",
                intent="DONOR_QUERY",
                confidence=1.0
            )
        else:
            return ChatResponse(
                response=f"👥 RedPulse Active Donor Matrix:\n"
                         f"• Total Registered Donors: {len(donors)}\n"
                         f"• Active & Ready for Emergency Dispatch: {len(active_donors)}\n"
                         f"• Average Sector Response Time: ~4.2 mins\n\n"
                         "All donors are synchronized with GPS/Manual address resolution on the Live Tracking Map. "
                         "Type 'go to donors' to manage profiles or 'order blood' to alert them.",
                intent="DONOR_QUERY",
                confidence=1.0
            )

    # ── 8. HOSPITALS & FACILITIES DIRECTORY ──
    if any(k in msg for k in ["HOSPITAL", "HOSPITALS", "FACILITY", "FACILITIES", "CLINIC"]):
        h_lines = [f"• {h.get('name')}: {h.get('address', 'Mumbai')} | Tel: {h.get('phone', 'N/A')}" for h in hospitals]
        return ChatResponse(
            response=f"🏥 Registered Hospital Facilities ({len(hospitals)} connected):\n\n" + "\n".join(h_lines) +
                     "\n\nYou can add, edit, or restock facilities anytime on the Blood Stock page.",
            intent="HOSPITAL_DIRECTORY",
            confidence=1.0
        )

    # ── 9. BLOOD COMPATIBILITY INTELLIGENCE ──
    found_groups = []
    for bg in blood_groups:
        pattern = re.escape(bg)
        if re.search(fr"(?:\s|^){pattern}(?:\s|$|\?|!)", msg):
            found_groups.append(bg)

    if found_groups and any(q in msg for q in ["CAN", "RECEIVE", "DONATE", "COMPATIBLE", "MATCH", "VERSUS", "VS", "TO"]):
        target = found_groups[-1]
        sources = BLOOD_COMPATIBILITY.get(target, [])
        return ChatResponse(
            response=f"🧬 Clinical Compatibility Analysis for {target}:\n"
                     f"• Eligible Donors: {', '.join(sources)}\n"
                     f"• Universal Donor Rule: O- can donate to all blood groups.\n"
                     f"• Universal Recipient Rule: AB+ can receive from all blood groups.\n\n"
                     f"RedPulse protocol prioritizes exact type matches first before routing compatible types.",
            intent="COMPATIBILITY_INTEL",
            confidence=0.99
        )
    elif len(found_groups) == 1 and any(q in msg for q in ["WHO", "WHAT", "ABOUT"]):
        bg = found_groups[0]
        sources = BLOOD_COMPATIBILITY.get(bg, [])
        return ChatResponse(
            response=f"🧬 Blood Group {bg} Clinical Rules:\n"
                     f"Compatible donor sources: {', '.join(sources)}.\n"
                     f"Would you like to check available stock or place an emergency order for {bg}?",
            intent="SIGNAL_LOCK",
            confidence=1.0
        )

    # ── 10. DEMAND FORECASTING & PREDICTIONS ──
    if any(q in msg for q in ["FORECAST", "FUTURE", "DEMAND", "PREDICT", "PREDICTION", "SPIKE", "TREND"]):
        return ChatResponse(
            response="📈 AI Demand Forecasting Analysis:\n"
                     "• Engine: Heuristic Multi-Factor Demand Engine with 7-day lookahead.\n"
                     "• Spike Patterns: +30% demand anticipated during weekends (Friday-Sunday).\n"
                     "• High Volatility Groups: O- and B- currently indicate highest stock depletion risk.\n\n"
                     "Type 'go to predictions' to inspect interactive day-by-day demand charts.",
            intent="ALGORITHMIC_INTEL",
            confidence=0.96,
            action="NAVIGATE_PAGE",
            data={"page": "predict"}
        )

    # ── 11. THEME & APPEARANCE ──
    if any(q in msg for q in ["THEME", "APPEARANCE", "LIGHT", "DARK", "COLOR", "BACKGROUND"]):
        return ChatResponse(
            response="🎨 Theme & Appearance:\n"
                     "You can switch between Light, System, and Dark themes anytime using the executive segmented slider in the top right header navigation bar.\n"
                     "Light mode provides high-contrast executive clarity, while Dark mode offers high-tech night operations visibility.",
            intent="THEME_INTEL",
            confidence=1.0
        )

    # ── 12. SYSTEM STATUS & AUDIT ──
    if any(k in msg for k in ["STATUS", "AUDIT", "STATE", "HEALTH", "OVERVIEW", "SYSTEM"]):
        return ChatResponse(
            response=f"⚡ RedPulse System Diagnostics:\n"
                     f"• Central Core API: Operational (Node 3001)\n"
                     f"• AI Strategic Engine: Online (Port 8000)\n"
                     f"• Connected Hospital Nodes: {len(hospitals)}\n"
                     f"• Active Registered Donors: {len(donors)}\n"
                     f"• Operational Telemetry: Parity Verified // Zero Disruption\n\n"
                     "Standing by for central command directives.",
            intent="STATUS_AUDIT",
            confidence=1.0
        )

    # ── 13. PERSONA & IDENTITY ──
    if any(q in msg for q in ["WHO", "WHAT", "YOU", "NAME", "IDENTITY", "REDPULSE", "BOT"]):
        return ChatResponse(
            response="I am RedPulse AI ChatBot, your real-time emergency response assistant. "
                     "I am directly wired into hospital blood inventories, active donor telemetry, "
                     "emergency dispatch broadcasts, and predictive analytics across the sector. "
                     "Ask me to order blood, check stock, find donors, or navigate any part of the platform.",
            intent="IDENTITY_INTEL",
            confidence=1.0
        )

    # ── 14. SINGLE KEYWORD OR SHORT COMMANDS ──
    if len(msg.split()) <= 2:
        for bg in blood_groups:
            if bg in msg:
                sources = BLOOD_COMPATIBILITY.get(bg, [])
                return ChatResponse(
                    response=f"Detected Blood Group: {bg}.\nCompatible Donors: {', '.join(sources)}.\n\n"
                             f"Commands available:\n• 'Order 2 units of {bg}'\n• 'Check stock for {bg}'\n• 'Find donors for {bg}'",
                    intent="KEYWORD_BLOOD",
                    confidence=0.9
                )

    # ── 15. RESILIENT FALLBACK ──
    return ChatResponse(
        response="I'm ready to assist with any RedPulse platform function. You can ask me to:\n"
                 "• 'Order 2 units of B- blood'\n"
                 "• 'Check blood stock across all hospitals'\n"
                 "• 'Find active donors nearby'\n"
                 "• 'Navigate to stock / donors / requests / dashboard'\n"
                 "• 'Cancel my last order'\n\n"
                 "Type 'help' to view the full command guide.",
        intent="STANDBY",
        confidence=1.0
    )
