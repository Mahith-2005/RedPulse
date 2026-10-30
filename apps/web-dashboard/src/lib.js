import { io } from 'socket.io-client'
import {
  fetchGooglePlacesSuggestions,
  resolveGooglePlaceLocation,
  reverseGeocodeGoogle,
  getStoredGoogleApiKey,
  saveGoogleApiKey,
  loadGoogleMapsSDK
} from './googleMapsService.js'

export {
  fetchGooglePlacesSuggestions,
  resolveGooglePlaceLocation,
  reverseGeocodeGoogle,
  getStoredGoogleApiKey,
  saveGoogleApiKey,
  loadGoogleMapsSDK
}

const SOCKET_URL = 'http://localhost:3001'
const API_BASE = '/api'

// ── Socket ──────────────────────────────────────────────────
export let socket = null

export function connectSocket(onConnect) {
  socket = io(SOCKET_URL, { transports: ['websocket', 'polling'] })
  socket.on('connect', () => {
    socket.emit('join_dashboard', { hospitalId: 'demo' })
    onConnect?.()
  })
  return socket
}

// ── API helpers ─────────────────────────────────────────────
const getToken = () => {
  const t = localStorage.getItem('rp_token')
  console.log(`[AUTH] getToken from storage: ${t ? t.substring(0, 15) + '...' : 'MISSING'}`)
  return t
}

const headers = () => {
  const h = { 'Content-Type': 'application/json' }
  const token = getToken()
  if (token && token !== 'undefined' && token !== 'null') {
    h.Authorization = `Bearer ${token}`
  }
  return h
}

async function apiFetch(path, opts = {}) {
  const method = opts.method || 'GET'
  console.log(`[API-DEBUG] START: ${method} ${path}`)
  
  const res = await fetch(API_BASE + path, { 
    headers: headers(), 
    ...opts 
  })
  
  if (!res.ok) {
    console.error(`[API-DEBUG] FAILED: ${method} ${path} | Status: ${res.status}`)
    if (res.status === 401) {
      console.warn('[API-DEBUG] 401 Detected -> Clearing local token')
      localStorage.removeItem('rp_token')
    }
    const err = await res.json().catch(() => ({}))
    throw new Error(err.message || `HTTP ${res.status}`)
  }
  
  console.log(`[API-DEBUG] SUCCESS: ${method} ${path}`)
  return res.json()
}

export const api = {
  login: (email, password) =>
    apiFetch('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),

  register: (dto) =>
    apiFetch('/auth/register', { method: 'POST', body: JSON.stringify(dto) }),

  loginByHospital: (hospitalId, password) =>
    apiFetch('/auth/login/hospital', { method: 'POST', body: JSON.stringify({ hospitalId, password }) }),

  // Hospitals
  getDashboard: (id) => apiFetch(`/hospitals/${id}/dashboard`),
  getStats:     ()   => apiFetch('/hospitals/stats'),
  getAllHospitals: () => apiFetch('/hospitals'),
  createHospital: (dto) => apiFetch('/hospitals', { method: 'POST', body: JSON.stringify(dto) }),
  updateHospital: (id, dto) => apiFetch(`/hospitals/${id}`, { method: 'PATCH', body: JSON.stringify(dto) }),
  deleteHospital: (id) => apiFetch(`/hospitals/${id}`, { method: 'DELETE' }),
  searchStockAcrossHospitals: (bloodGroup, units, lat, lng, excludeHospitalId) => {
    const params = new URLSearchParams()
    if (bloodGroup) params.append('bloodGroup', bloodGroup)
    if (units) params.append('units', units)
    if (lat != null) params.append('lat', lat)
    if (lng != null) params.append('lng', lng)
    if (excludeHospitalId) params.append('excludeHospitalId', excludeHospitalId)
    return apiFetch(`/hospitals/stock-search?${params.toString()}`)
  },
  updateBloodStock: (id, stock) =>
    apiFetch(`/hospitals/${id}/blood-stock`, { method: 'PATCH', body: JSON.stringify(stock) }),
  recordStockTransaction: (hospitalId, dto) =>
    apiFetch(`/hospitals/${hospitalId}/stock-transaction`, { method: 'POST', body: JSON.stringify(dto) }),
  getStockHistory: (hospitalId, limit = 50) =>
    apiFetch(`/hospitals/${hospitalId}/stock-history?limit=${limit}`),

  updateVerifiedRecipients: (dto) =>
    apiFetch('/hospitals/me/verified-recipients', { method: 'PATCH', body: JSON.stringify(dto) }),

  // Requests
  getRequests: (status) => apiFetch(`/requests${status ? `?status=${status}` : ''}`),
  createRequest: (dto)  => apiFetch('/requests', { method: 'POST', body: JSON.stringify(dto) }),
  cancelRequest: (id)   => apiFetch(`/requests/${id}/cancel`, { method: 'PATCH' }),
  getResponses:  (id)   => apiFetch(`/requests/${id}/responses`),
  respondToRequest: (id, action = 'ACCEPTED', reason = '') =>
    apiFetch(`/requests/${id}/respond`, { method: 'POST', body: JSON.stringify({ action, reason }) }),

  // Donors
  getDonors: () => apiFetch('/donors'),
  updateDonor: (id, dto) => apiFetch(`/donors/${id}`, { method: 'PATCH', body: JSON.stringify(dto) }),
  deleteDonor: (id) => apiFetch(`/donors/${id}`, { method: 'DELETE' }),

  // Tracking
  getTracking: (requestId) => apiFetch(`/tracking/${requestId}`),
  completeTracking: (requestId) => apiFetch(`/tracking/${requestId}/complete`, { method: 'POST' }),

  // Admin & Registrations Verification
  getPendingRegistrations: () => apiFetch('/admin/pending-registrations'),
  approveRegistration: (userId, approvedBy) =>
    apiFetch(`/admin/approve-registration/${userId}`, { method: 'PATCH', body: JSON.stringify({ approvedBy }) }),
  rejectRegistration: (userId, reason) =>
    apiFetch(`/admin/reject-registration/${userId}`, { method: 'PATCH', body: JSON.stringify({ reason }) }),
}

// ── Curated High-Fidelity Landmark Knowledge Matrix for zero-latency instant suggestions ──
const VERIFIED_LANDMARKS = [
  // ── Universities & Institutions ──
  {
    keywords: ['kl university', 'kl univerity', 'koneru lakshmaiah', 'kl deemed', 'klef', 'vaddeswaram', 'klu'],
    title: 'Koneru Lakshmaiah Deemed to be University (KL University)',
    subtitle: 'Green Fields, Vaddeswaram, Guntur District, Andhra Pradesh 522502',
    address: 'KL University, Green Fields, Vaddeswaram',
    city: 'Vaddeswaram',
    state: 'Andhra Pradesh',
    pincode: '522502',
    lat: 16.4422,
    lng: 80.6253,
    type: 'university'
  },
  {
    keywords: ['kl university hyderabad', 'kl hyderabad', 'klu hyderabad', 'bowrampet'],
    title: 'KL University Hyderabad Campus',
    subtitle: 'Bowrampet, Medchal-Malkajgiri, Hyderabad, Telangana 500043',
    address: 'KL University Hyderabad, Bowrampet',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500043',
    lat: 17.5750,
    lng: 78.4060,
    type: 'university'
  },
  {
    keywords: ['vit', 'vit vellore', 'vellore institute of technology'],
    title: 'Vellore Institute of Technology (VIT Vellore)',
    subtitle: 'Katpadi, Vellore, Tamil Nadu 632014',
    address: 'VIT University, Katpadi',
    city: 'Vellore',
    state: 'Tamil Nadu',
    pincode: '632014',
    lat: 12.9698,
    lng: 79.1559,
    type: 'university'
  },
  {
    keywords: ['vit ap', 'vit amaravati', 'vit andhra pradesh'],
    title: 'VIT-AP University (Amaravati)',
    subtitle: 'Beside AP Inavolu, Amaravati, Andhra Pradesh 522237',
    address: 'VIT-AP University, Inavolu',
    city: 'Amaravati',
    state: 'Andhra Pradesh',
    pincode: '522237',
    lat: 16.4971,
    lng: 80.4992,
    type: 'university'
  },
  {
    keywords: ['srm', 'srm university', 'srm ktr', 'srm kattankulathur'],
    title: 'SRM Institute of Science and Technology',
    subtitle: 'Potheri, SRM Nagar, Kattankulathur, Tamil Nadu 603203',
    address: 'SRM University, Kattankulathur',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pincode: '603203',
    lat: 12.8230,
    lng: 80.0444,
    type: 'university'
  },
  {
    keywords: ['srm ap', 'srm amaravati'],
    title: 'SRM University-AP (Amaravati)',
    subtitle: 'Neerukonda, Mangalagiri Mandal, Amaravati, Andhra Pradesh 522502',
    address: 'SRM University-AP, Neerukonda',
    city: 'Amaravati',
    state: 'Andhra Pradesh',
    pincode: '522502',
    lat: 16.4635,
    lng: 80.5082,
    type: 'university'
  },
  {
    keywords: ['iit bombay', 'iit powai'],
    title: 'IIT Bombay (Indian Institute of Technology)',
    subtitle: 'Main Gate Road, Powai, Mumbai, Maharashtra 400076',
    address: 'IIT Bombay, Powai',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400076',
    lat: 19.1334,
    lng: 72.9133,
    type: 'university'
  },
  {
    keywords: ['iit delhi', 'iit hauz khas'],
    title: 'IIT Delhi (Indian Institute of Technology)',
    subtitle: 'Hauz Khas, New Delhi, Delhi 110016',
    address: 'IIT Delhi, Hauz Khas',
    city: 'New Delhi',
    state: 'Delhi',
    pincode: '110016',
    lat: 28.5450,
    lng: 77.1926,
    type: 'university'
  },
  {
    keywords: ['iit madras', 'iit chennai'],
    title: 'IIT Madras (Indian Institute of Technology)',
    subtitle: 'Sardar Patel Road, Adyar, Chennai, Tamil Nadu 600036',
    address: 'IIT Madras, Adyar',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pincode: '600036',
    lat: 12.9915,
    lng: 80.2337,
    type: 'university'
  },
  {
    keywords: ['bits pilani', 'bits hyderabad'],
    title: 'BITS Pilani Hyderabad Campus',
    subtitle: 'Jawahar Nagar, Kapra Mandal, Medchal, Hyderabad, Telangana 500078',
    address: 'BITS Pilani Hyderabad, Jawahar Nagar',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500078',
    lat: 17.5449,
    lng: 78.5718,
    type: 'university'
  },
  {
    keywords: ['gitam vizag', 'gitam visakhapatnam', 'gitam university'],
    title: 'GITAM Deemed to be University (Visakhapatnam)',
    subtitle: 'Gandhi Nagar, Rushikonda, Visakhapatnam, Andhra Pradesh 530045',
    address: 'GITAM University, Rushikonda',
    city: 'Visakhapatnam',
    state: 'Andhra Pradesh',
    pincode: '530045',
    lat: 17.7813,
    lng: 83.3776,
    type: 'university'
  },
  {
    keywords: ['vignan university', 'vignan guntur', 'vadlamudi'],
    title: "Vignan's Foundation for Science, Technology & Research",
    subtitle: 'Vadlamudi, Guntur District, Andhra Pradesh 522213',
    address: 'Vignan University, Vadlamudi',
    city: 'Guntur',
    state: 'Andhra Pradesh',
    pincode: '522213',
    lat: 16.2330,
    lng: 80.5510,
    type: 'university'
  },

  // ── Hospitals & Healthcare Centers ──
  {
    keywords: ['aiims mangalagiri', 'aiims andhra', 'aiims guntur'],
    title: 'AIIMS Mangalagiri (All India Institute of Medical Sciences)',
    subtitle: 'NH 16, Mangalagiri, Guntur District, Andhra Pradesh 522503',
    address: 'AIIMS Mangalagiri, NH 16',
    city: 'Mangalagiri',
    state: 'Andhra Pradesh',
    pincode: '522503',
    lat: 16.4258,
    lng: 80.5583,
    type: 'hospital'
  },
  {
    keywords: ['aiims delhi', 'aiims new delhi', 'aiims ansari nagar', 'aiims'],
    title: 'AIIMS New Delhi (All India Institute of Medical Sciences)',
    subtitle: 'Sri Aurobindo Marg, Ansari Nagar, New Delhi, Delhi 110029',
    address: 'AIIMS, Sri Aurobindo Marg, Ansari Nagar',
    city: 'New Delhi',
    state: 'Delhi',
    pincode: '110029',
    lat: 28.5672,
    lng: 77.2100,
    type: 'hospital'
  },
  {
    keywords: ['apollo hospital vijayawada', 'apollo vijayawada'],
    title: 'Apollo Hospitals Vijayawada',
    subtitle: 'Pinnamaneni Poly Clinic Road, Suryaraopeta, Vijayawada, Andhra Pradesh 520002',
    address: 'Apollo Hospitals, Suryaraopeta',
    city: 'Vijayawada',
    state: 'Andhra Pradesh',
    pincode: '520002',
    lat: 16.5120,
    lng: 80.6385,
    type: 'hospital'
  },
  {
    keywords: ['manipal hospital vijayawada', 'manipal tadepalli'],
    title: 'Manipal Hospital Vijayawada',
    subtitle: 'Kanakadurga Varadhi, Tadepalli, Guntur / Vijayawada, Andhra Pradesh 522501',
    address: 'Manipal Hospital, Kanakadurga Varadhi, Tadepalli',
    city: 'Vijayawada',
    state: 'Andhra Pradesh',
    pincode: '522501',
    lat: 16.4905,
    lng: 80.6200,
    type: 'hospital'
  },
  {
    keywords: ['ramesh hospitals guntur', 'ramesh hospital guntur'],
    title: 'Ramesh Hospitals Guntur',
    subtitle: 'Collector Office Road, Nagarampalem, Guntur, Andhra Pradesh 522004',
    address: 'Ramesh Hospitals, Collector Office Road',
    city: 'Guntur',
    state: 'Andhra Pradesh',
    pincode: '522004',
    lat: 16.3067,
    lng: 80.4365,
    type: 'hospital'
  },
  {
    keywords: ['apollo hospital hyderabad', 'apollo jubilee hills'],
    title: 'Apollo Hospitals Jubilee Hills',
    subtitle: 'Road No 72, Opp Bharatiya Vidya Bhavan, Jubilee Hills, Hyderabad, Telangana 500033',
    address: 'Apollo Hospitals, Road No 72, Jubilee Hills',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500033',
    lat: 17.4244,
    lng: 78.4124,
    type: 'hospital'
  },
  {
    keywords: ['lilavati hospital', 'lilavati bandra', 'lilavati'],
    title: 'Lilavati Hospital & Research Centre',
    subtitle: 'A-791, Bandra Reclamation, Bandra West, Mumbai, Maharashtra 400050',
    address: 'Lilavati Hospital, Bandra Reclamation, Bandra West',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400050',
    lat: 19.0519,
    lng: 72.8291,
    type: 'hospital'
  },
  {
    keywords: ['kem hospital', 'kem parel', 'king edward'],
    title: 'KEM Hospital (King Edward Memorial)',
    subtitle: 'Acharya Donde Marg, Parel East, Mumbai, Maharashtra 400012',
    address: 'KEM Hospital, Acharya Donde Marg, Parel',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400012',
    lat: 19.0028,
    lng: 72.8427,
    type: 'hospital'
  },
  {
    keywords: ['apex medical', 'apex hospital', 'apex bandra'],
    title: 'Apex Medical Center',
    subtitle: 'Waterfield Road, Bandra West, Mumbai, Maharashtra 400050',
    address: 'Apex Medical Center, Bandra West',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400050',
    lat: 19.0544,
    lng: 72.8402,
    type: 'hospital'
  },
  {
    keywords: ['city general', 'dadar hospital'],
    title: 'City General Hospital',
    subtitle: 'Dadar Central, Mumbai, Maharashtra 400028',
    address: 'City General Hospital, Dadar Central',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400028',
    lat: 19.0178,
    lng: 72.8478,
    type: 'hospital'
  },
  {
    keywords: ['hinduja hospital', 'hinduja mahim'],
    title: 'P. D. Hinduja Hospital & Medical Research Centre',
    subtitle: 'Veer Savarkar Marg, Mahim West, Mumbai, Maharashtra 400016',
    address: 'Hinduja Hospital, Veer Savarkar Marg, Mahim',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400016',
    lat: 19.0330,
    lng: 72.8390,
    type: 'hospital'
  },
  {
    keywords: ['tata memorial', 'tata cancer', 'tmc parel'],
    title: 'Tata Memorial Hospital',
    subtitle: 'Dr. E Borges Road, Parel, Mumbai, Maharashtra 400012',
    address: 'Tata Memorial Hospital, Parel',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400012',
    lat: 19.0048,
    lng: 72.8432,
    type: 'hospital'
  },
  {
    keywords: ['kokilaben hospital', 'kokilaben ambani hospital', 'kokilaben andheri'],
    title: 'Kokilaben Dhirubhai Ambani Hospital',
    subtitle: 'Rao Saheb, Achutrao Patwardhan Marg, Four Bungalows, Andheri West, Mumbai 400053',
    address: 'Kokilaben Hospital, Four Bungalows, Andheri West',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400053',
    lat: 19.1312,
    lng: 72.8250,
    type: 'hospital'
  },
  {
    keywords: ['fortis hospital mulund', 'fortis mulund', 'fortis hospital mumbai'],
    title: 'Fortis Hospital Mulund',
    subtitle: 'Mulund Goregaon Link Road, Industrial Area, Bhandup West, Mumbai 400078',
    address: 'Fortis Hospital, Mulund Goregaon Link Road',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400078',
    lat: 19.1601,
    lng: 72.9372,
    type: 'hospital'
  },

  // ── Key Cities & Areas ──
  {
    keywords: ['vijayawada', 'benz circle', 'mg road vijayawada'],
    title: 'Benz Circle, Vijayawada',
    subtitle: 'MG Road, Vijayawada, NTR District, Andhra Pradesh 520010',
    address: 'Benz Circle, MG Road',
    city: 'Vijayawada',
    state: 'Andhra Pradesh',
    pincode: '520010',
    lat: 16.5020,
    lng: 80.6480,
    type: 'area'
  },
  {
    keywords: ['guntur', 'brodipet guntur', 'arundelpet guntur', 'lakshmipuram guntur'],
    title: 'Brodipet, Guntur',
    subtitle: 'Guntur Urban, Guntur District, Andhra Pradesh 522002',
    address: 'Brodipet Main Road',
    city: 'Guntur',
    state: 'Andhra Pradesh',
    pincode: '522002',
    lat: 16.3110,
    lng: 80.4410,
    type: 'area'
  },
  {
    keywords: ['bandra west', 'bandra station', 'hill road'],
    title: 'Bandra West',
    subtitle: 'Mumbai Western Suburbs, Maharashtra 400050',
    address: 'Hill Road, Bandra West',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400050',
    lat: 19.0583,
    lng: 72.8303,
    type: 'area'
  },
  {
    keywords: ['dadar central', 'dadar west', 'dadar'],
    title: 'Dadar Central',
    subtitle: 'Dadar, Mumbai, Maharashtra 400028',
    address: 'Dadar Central, Mumbai',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400028',
    lat: 19.0178,
    lng: 72.8478,
    type: 'area'
  },
  {
    keywords: ['andheri west', 'andheri'],
    title: 'Andheri West',
    subtitle: 'Mumbai Suburban District, Maharashtra 400058',
    address: 'SV Road, Andheri West',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400058',
    lat: 19.1197,
    lng: 72.8464,
    type: 'area'
  },

  // ── Hyderabad & Telangana Sector Landmarks ──
  {
    keywords: ['kukatpally', 'kukatpally hyderabad', 'kphb', 'kphb colony'],
    title: 'Kukatpally / KPHB Colony',
    subtitle: 'Kukatpally, Hyderabad, Medchal-Malkajgiri District, Telangana 500072',
    address: 'Kukatpally Main Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500072',
    lat: 17.4933,
    lng: 78.3914,
    type: 'area'
  },
  {
    keywords: ['miyapur', 'miyapur hyderabad', 'allwyn x road'],
    title: 'Miyapur, Hyderabad',
    subtitle: 'Miyapur, Hyderabad, Telangana 500049',
    address: 'Miyapur Main Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500049',
    lat: 17.4968,
    lng: 78.3614,
    type: 'area'
  },
  {
    keywords: ['rainbow hospital', 'rainbow hospital miyapur', 'rainbow childrens hospital miyapur'],
    title: 'Rainbow Children\'s Hospital, Miyapur',
    subtitle: 'Nizampet - Miyapur Road, Mumbai Highway, Miyapur, Hyderabad, Telangana 500072',
    address: 'Rainbow Children\'s Hospital, Miyapur Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500072',
    lat: 17.4998,
    lng: 78.3842,
    type: 'hospital'
  },
  {
    keywords: ['apollo hospital kukatpally', 'apollo kukatpally', 'apollo clinic kukatpally', 'apollo hospital jubilee hills', 'apollo jubilee hills'],
    title: 'Apollo Hospitals, Jubilee Hills / Kukatpally Sector',
    subtitle: 'Road No 72, Film Nagar, Jubilee Hills, Hyderabad, Telangana 500033',
    address: 'Apollo Hospitals, Road No 72, Jubilee Hills',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500033',
    lat: 17.4265,
    lng: 78.4116,
    type: 'hospital'
  },
  {
    keywords: ['srikara hospital', 'srikara hospital ecil', 'srikara ecil'],
    title: 'Srikara Hospital, ECIL',
    subtitle: 'Sainikpuri-ECIL Main Road, Kapra, Hyderabad, Telangana 500062',
    address: 'Srikara Hospital, Sainikpuri-ECIL Main Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500062',
    lat: 17.4812,
    lng: 78.5583,
    type: 'hospital'
  },
  {
    keywords: ['jubilee hills', 'jubilee hills hyderabad', 'road no 36', 'road no 45'],
    title: 'Jubilee Hills, Hyderabad',
    subtitle: 'Jubilee Hills, Hyderabad, Telangana 500033',
    address: 'Road No 36, Jubilee Hills',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500033',
    lat: 17.4319,
    lng: 78.4073,
    type: 'area'
  },
  {
    keywords: ['banjara hills', 'banjara hills hyderabad', 'road no 12', 'road no 1 banjara hills'],
    title: 'Banjara Hills, Hyderabad',
    subtitle: 'Banjara Hills, Hyderabad, Telangana 500034',
    address: 'Road No 12, Banjara Hills',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500034',
    lat: 17.4156,
    lng: 78.4357,
    type: 'area'
  },
  {
    keywords: ['gachibowli', 'gachibowli hyderabad', 'financial district'],
    title: 'Gachibowli, Hyderabad',
    subtitle: 'Gachibowli, Hyderabad, Telangana 500032',
    address: 'Gachibowli Stadium Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500032',
    lat: 17.4401,
    lng: 78.3489,
    type: 'area'
  },
  {
    keywords: ['nizampet', 'nizampet village', 'nizampet hyderabad'],
    title: 'Nizampet, Hyderabad',
    subtitle: 'Nizampet, Hyderabad, Telangana 500090',
    address: 'Nizampet Main Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500090',
    lat: 17.5186,
    lng: 78.3844,
    type: 'area'
  },
  {
    keywords: ['secunderabad', 'secunderabad railway station', 'paradise secunderabad'],
    title: 'Secunderabad Central',
    subtitle: 'Secunderabad, Hyderabad, Telangana 500003',
    address: 'MG Road, Secunderabad',
    city: 'Secunderabad',
    state: 'Telangana',
    pincode: '500003',
    lat: 17.4399,
    lng: 78.4983,
    type: 'area'
  },
  {
    keywords: ['kims hospital', 'kims secunderabad', 'krishna institute'],
    title: 'KIMS Hospitals, Secunderabad',
    subtitle: 'Minister Road, Krishna Nagar Colony, Begumpet, Secunderabad, Telangana 500003',
    address: 'KIMS Hospitals, Minister Road',
    city: 'Secunderabad',
    state: 'Telangana',
    pincode: '500003',
    lat: 17.4385,
    lng: 78.4878,
    type: 'hospital'
  },
  {
    keywords: ['yashoda hospital', 'yashoda somajiguda', 'yashoda hospital hyderabad'],
    title: 'Yashoda Hospital, Somajiguda',
    subtitle: 'Raj Bhavan Road, Matha Nagar, Somajiguda, Hyderabad, Telangana 500082',
    address: 'Yashoda Hospital, Raj Bhavan Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500082',
    lat: 17.4262,
    lng: 78.4593,
    type: 'hospital'
  },
  {
    keywords: ['care hospital', 'care hospital banjara hills'],
    title: 'Care Hospital, Banjara Hills',
    subtitle: 'Road No 1, Prem Nagar, Banjara Hills, Hyderabad, Telangana 500034',
    address: 'Care Hospital, Road No 1, Banjara Hills',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500034',
    lat: 17.4168,
    lng: 78.4472,
    type: 'hospital'
  },
  {
    keywords: ['continental hospital', 'continental gachibowli'],
    title: 'Continental Hospitals, Gachibowli',
    subtitle: 'Plot No 3, Road No 2, IT & Financial District, Nanakramguda, Gachibowli, Hyderabad 500032',
    address: 'Continental Hospitals, Financial District, Gachibowli',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500032',
    lat: 17.4206,
    lng: 78.3475,
    type: 'hospital'
  },
  {
    keywords: ['ameerpet', 'ameerpet hyderabad', 'ameerpet metro'],
    title: 'Ameerpet, Hyderabad',
    subtitle: 'Ameerpet, Hyderabad, Telangana 500016',
    address: 'Ameerpet Cross Roads',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500016',
    lat: 17.4375,
    lng: 78.4482,
    type: 'area'
  },
  {
    keywords: ['madhapur', 'madhapur hyderabad', 'inorbit mall'],
    title: 'Madhapur, Hyderabad',
    subtitle: 'Madhapur, Hyderabad, Telangana 500081',
    address: 'Madhapur Main Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500081',
    lat: 17.4483,
    lng: 78.3915,
    type: 'area'
  },
  {
    keywords: ['kondapur', 'kondapur hyderabad', 'botanical garden'],
    title: 'Kondapur, Hyderabad',
    subtitle: 'Kondapur, Hyderabad, Telangana 500084',
    address: 'Kondapur Main Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500084',
    lat: 17.4699,
    lng: 78.3578,
    type: 'area'
  },
  {
    keywords: ['dilsukhnagar', 'dilsukhnagar hyderabad'],
    title: 'Dilsukhnagar, Hyderabad',
    subtitle: 'Dilsukhnagar, Hyderabad, Telangana 500060',
    address: 'Dilsukhnagar Main Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500060',
    lat: 17.3688,
    lng: 78.5247,
    type: 'area'
  },
  {
    keywords: ['charminar', 'charminar hyderabad', 'old city hyderabad'],
    title: 'Charminar, Old City',
    subtitle: 'Charminar, Hyderabad, Telangana 500002',
    address: 'Charminar Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500002',
    lat: 17.3616,
    lng: 78.4747,
    type: 'area'
  },
  {
    keywords: ['hitec city hyderabad', 'hitec city', 'madhapur'],
    title: 'HITEC City, Madhapur',
    subtitle: 'HITEC City, Hyderabad, Telangana 500081',
    address: 'Hitec City Main Road, Madhapur',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500081',
    lat: 17.4474,
    lng: 78.3762,
    type: 'area'
  },
  {
    keywords: ['koramangala bangalore', 'koramangala bengaluru', 'koramangala'],
    title: 'Koramangala, Bengaluru',
    subtitle: 'South Bengaluru, Karnataka 560034',
    address: '80 Feet Road, Koramangala 4th Block',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560034',
    lat: 12.9352,
    lng: 77.6245,
    type: 'area'
  }
];

export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const numLat1 = Number(lat1);
  const numLon1 = Number(lon1);
  const numLat2 = Number(lat2);
  const numLon2 = Number(lon2);
  if (isNaN(numLat1) || isNaN(numLon1) || isNaN(numLat2) || isNaN(numLon2)) return null;

  const R = 6371; // Earth radius in km
  const dLat = ((numLat2 - numLat1) * Math.PI) / 180;
  const dLon = ((numLon2 - numLon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((numLat1 * Math.PI) / 180) *
      Math.cos((numLat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function getActiveContextCoords() {
  if (typeof window === 'undefined') return { lat: 17.3850, lng: 78.4867 }; // Default Hyderabad
  try {
    const raw = localStorage.getItem('rp_user_location') || localStorage.getItem('rp_active_coords');
    if (raw) {
      const p = JSON.parse(raw);
      if (p.lat && p.lng) return { lat: Number(p.lat), lng: Number(p.lng) };
    }
  } catch (_) {}
  return { lat: 17.3850, lng: 78.4867 }; // Hyderabad center
}

const suggestionsCache = new Map();

export async function fetchAddressSuggestions(rawQuery, contextCoords = null) {
  if (!rawQuery || typeof rawQuery !== 'string') return [];
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  // Determine active bias coordinates (e.g. Hyderabad, or explicit context coords)
  const biasCoords = contextCoords && typeof contextCoords.lat === 'number' && typeof contextCoords.lng === 'number'
    ? contextCoords
    : getActiveContextCoords();

  // Check in-memory cache
  const cacheKey = `${query.toLowerCase()}@${biasCoords.lat.toFixed(2)},${biasCoords.lng.toFixed(2)}`;
  if (suggestionsCache.has(cacheKey)) {
    return suggestionsCache.get(cacheKey);
  }

  // 1. Try Google Maps Places Autocomplete with proximity bias
  try {
    const googlePredictions = await fetchGooglePlacesSuggestions(query, biasCoords);
    if (googlePredictions && googlePredictions.length > 0) {
      suggestionsCache.set(cacheKey, googlePredictions);
      return googlePredictions;
    }
  } catch (_) {}

  // Normalize common typing errors & abbreviations
  let normalized = query
    .replace(/\buniverity\b/gi, 'university')
    .replace(/\buniv\b/gi, 'university')
    .replace(/\bhosptal\b/gi, 'hospital')
    .replace(/\bhsptl\b/gi, 'hospital')
    .replace(/\bcolg\b/gi, 'college')
    .replace(/\bclg\b/gi, 'college')
    .replace(/\bmedcal\b/gi, 'medical')
    .replace(/\binstitue\b/gi, 'institute');

  const lowerNorm = normalized.toLowerCase();
  const results = [];
  const seenCoords = new Set();

  const addResult = (item) => {
    const lat = Number(item.lat);
    const lng = Number(item.lng);
    if (isNaN(lat) || isNaN(lng)) return;
    const coordKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (seenCoords.has(coordKey)) return;
    seenCoords.add(coordKey);
    results.push({
      ...item,
      lat,
      lng
    });
  };

  // 2. Instant match from verified landmark matrix (0ms)
  for (const item of VERIFIED_LANDMARKS) {
    const matched = item.keywords.some(kw => {
      return lowerNorm.includes(kw) || kw.includes(lowerNorm);
    });
    if (matched) {
      addResult({
        id: `verified-${item.lat}-${item.lng}`,
        title: item.title,
        subtitle: item.subtitle,
        address: item.address,
        city: item.city,
        state: item.state,
        pincode: item.pincode,
        lat: item.lat,
        lng: item.lng,
        type: item.type,
        source: 'VERIFIED'
      });
    }
  }

  // Build primary and fallback queries (stripping door/flat/plot numbers so local addresses resolve)
  let osmQuery = normalized;
  if (/^kl\s/i.test(normalized) || normalized.toLowerCase() === 'kl university') {
    osmQuery = 'Koneru Lakshmaiah University Vaddeswaram';
  }

  // Progressive subquery (if user typed "flat 102, sai residency, vaddeswaram, guntur", extract tail segments)
  const segments = normalized.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
  const tailQuery = segments.length > 1 ? segments.slice(-2).join(', ') : '';

  // 3. Parallel Multi-Source Remote Queries with Proximity Biasing
  const fetchNominatimQuery = async (searchStr) => {
    if (!searchStr) return [];
    try {
      const vb = biasCoords.lat && biasCoords.lng
        ? `&viewbox=${biasCoords.lng - 0.5},${biasCoords.lat + 0.5},${biasCoords.lng + 0.5},${biasCoords.lat - 0.5}&bounded=0`
        : '';
      const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&q=${encodeURIComponent(searchStr)}${vb}&limit=8`;
      const headers = { 'Accept': 'application/json' };
      if (typeof window === 'undefined') {
        headers['User-Agent'] = 'RedPulseEmergency/1.0';
      }
      let res = await fetch(url, { headers });
      let data = res.ok ? await res.json() : [];

      // If full string returned 0, try searching primary words
      if (!Array.isArray(data) || data.length === 0) {
        const words = searchStr.split(/\s+/).filter(w => w.length > 2);
        if (words.length > 2) {
          const reduced = words.slice(0, 2).join(' ');
          const subUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&q=${encodeURIComponent(reduced)}${vb}&limit=5`;
          const subRes = await fetch(subUrl, { headers });
          if (subRes.ok) {
            data = await subRes.json();
          }
        }
      }

      if (!Array.isArray(data)) return [];
      return data.map(item => {
        const addr = item.address || {};
        const name = item.name || addr.amenity || addr.building || addr.road || item.display_name.split(',')[0];
        const city = addr.city || addr.town || addr.village || addr.suburb || addr.city_district || addr.county || '';
        const state = addr.state || '';
        const pincode = addr.postcode || '';
        const road = addr.road || addr.street || addr.neighbourhood || '';
        const address = road && road !== name ? `${name}, ${road}` : name;
        return {
          id: `osm-${item.osm_id || Math.random()}`,
          title: name,
          subtitle: item.display_name,
          address: address || name,
          city,
          state,
          pincode,
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon),
          type: item.type || 'place',
          source: 'GOOGLE_ALIGNED_OSM'
        };
      });
    } catch (_) {
      return [];
    }
  };

  const fetchOpenMeteo = async () => {
    try {
      const term = segments[0] || normalized;
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(term)}&count=6&language=en&format=json`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = await res.json();
      const items = data?.results || [];
      return items.map(item => ({
        id: `meteo-${item.id || Math.random()}`,
        title: item.name,
        subtitle: [item.admin1, item.admin2, item.country].filter(Boolean).join(', '),
        address: item.name,
        city: item.name,
        state: item.admin1 || '',
        pincode: item.postcodes?.[0] || '',
        lat: parseFloat(item.latitude),
        lng: parseFloat(item.longitude),
        type: 'place',
        source: 'OPEN-METEO'
      }));
    } catch (_) {
      return [];
    }
  };

  const fetchPhoton = async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const coordBias = biasCoords.lat && biasCoords.lng ? `&lat=${biasCoords.lat}&lon=${biasCoords.lng}` : '';
      const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(normalized)}${coordBias}&limit=8`;
      const res = await fetch(photonUrl, { signal: controller.signal });
      clearTimeout(timeoutId);
      if (!res.ok) return [];
      const data = await res.json();
      const features = data?.features || [];
      return features.map(f => {
        const props = f.properties || {};
        const coords = f.geometry?.coordinates || [];
        if (coords.length < 2) return null;
        const [lng, lat] = coords;
        const title = props.name || props.street || normalized;
        const city = props.city || props.county || '';
        const state = props.state || '';
        const pincode = props.postcode || '';
        const subtitle = [props.street, city, state, props.country].filter(Boolean).join(', ');
        return {
          id: `photon-${props.osm_id || Math.random()}`,
          title,
          subtitle: subtitle || title,
          address: props.street ? `${title}, ${props.street}` : title,
          city,
          state,
          pincode,
          lat: Number(lat),
          lng: Number(lng),
          type: props.osm_value || 'location',
          source: 'PHOTON'
        };
      }).filter(Boolean);
    } catch (_) {
      return [];
    }
  };

  const [osmRes, meteoRes, photonRes] = await Promise.allSettled([
    fetchNominatimQuery(osmQuery),
    fetchOpenMeteo(),
    fetchPhoton()
  ]);

  if (osmRes.status === 'fulfilled' && Array.isArray(osmRes.value)) {
    osmRes.value.forEach(addResult);
  }
  if (meteoRes.status === 'fulfilled' && Array.isArray(meteoRes.value)) {
    meteoRes.value.forEach(addResult);
  }
  if (photonRes.status === 'fulfilled' && Array.isArray(photonRes.value)) {
    photonRes.value.forEach(addResult);
  }

  // If results are still empty or very few and user provided multi-segment address, query tail segment
  if (results.length < 2 && tailQuery && tailQuery !== osmQuery) {
    try {
      const tailResults = await fetchNominatimQuery(tailQuery);
      tailResults.forEach(r => {
        addResult({
          ...r,
          title: `${segments[0]}, ${r.title}`
        });
      });
    } catch (_) {}
  }

  // Rank and prioritize results closest to user's proximity coordinates (e.g. Hyderabad first!)
  const scoredResults = results.map(item => {
    const dist = calculateDistanceKm(item.lat, item.lng, biasCoords.lat, biasCoords.lng);
    return {
      ...item,
      distanceKm: dist,
      formattedSubtitle: dist != null
        ? `${dist < 1 ? 'Near sector' : `${dist < 20 ? dist.toFixed(1) + ' km' : Math.round(dist) + ' km'}`} • ${item.subtitle || item.city || ''}`
        : item.subtitle
    };
  });

  scoredResults.sort((a, b) => {
    // If one has distance and other does not
    if (a.distanceKm != null && b.distanceKm == null) return -1;
    if (a.distanceKm == null && b.distanceKm != null) return 1;
    if (a.distanceKm != null && b.distanceKm != null) {
      // Prioritize places within 60km (nearby city / sector)
      const aNearby = a.distanceKm <= 60;
      const bNearby = b.distanceKm <= 60;
      if (aNearby && !bNearby) return -1;
      if (!aNearby && bNearby) return 1;
      return a.distanceKm - b.distanceKm;
    }
    return 0;
  });

  const finalResults = scoredResults.slice(0, 10);
  suggestionsCache.set(cacheKey, finalResults);
  return finalResults;
}

// ── Geocoding Helpers (Google Maps Geocoder + OSM Fallback) ───
export async function geocodeAddress(query, contextCoords = null) {
  if (!query || !query.trim()) return null;

  // 1. Try Google Maps Geocoder first if loaded
  if (window.google?.maps?.Geocoder) {
    try {
      const geocoder = new window.google.maps.Geocoder();
      const geoOptions = { address: query, componentRestrictions: { country: 'in' } };
      const bias = contextCoords || getActiveContextCoords();
      if (bias?.lat && bias?.lng && window.google?.maps?.LatLngBounds) {
        geoOptions.bounds = new window.google.maps.LatLngBounds(
          new window.google.maps.LatLng(bias.lat - 0.5, bias.lng - 0.5),
          new window.google.maps.LatLng(bias.lat + 0.5, bias.lng + 0.5)
        );
      }
      const googleRes = await new Promise((resolve) => {
        geocoder.geocode(geoOptions, (results, status) => {
          if (status === 'OK' && results && results[0]) {
            resolve(results[0]);
          } else {
            resolve(null);
          }
        });
      });

      if (googleRes) {
        const comps = googleRes.address_components || [];
        let city = '', state = '', pincode = '', route = '', sublocality = '';
        for (const c of comps) {
          const t = c.types || [];
          if (t.includes('locality')) city = c.long_name;
          else if (!city && t.includes('sublocality_level_1')) city = c.long_name;
          if (t.includes('administrative_area_level_1')) state = c.long_name;
          if (t.includes('postal_code')) pincode = c.long_name;
          if (t.includes('route')) route = c.long_name;
          if (t.includes('sublocality')) sublocality = c.long_name;
        }

        return {
          lat: googleRes.geometry.location.lat(),
          lng: googleRes.geometry.location.lng(),
          displayName: googleRes.formatted_address,
          address: [route, sublocality].filter(Boolean).join(', ') || googleRes.formatted_address.split(',')[0],
          city: city || 'Hyderabad',
          state: state || 'Telangana',
          pincode,
          fullAddress: googleRes.formatted_address,
          toString() { return this.fullAddress || this.displayName || ''; }
        };
      }
    } catch (e) {
      console.warn('[GOOGLE GEOCODE] fallback to Nominatim:', e);
    }
  }

  // 2. Fallback to OpenStreetMap Nominatim with progressive segment search
  try {
    const bias = contextCoords || getActiveContextCoords();
    const vb = bias?.lat && bias?.lng ? `&viewbox=${bias.lng - 0.5},${bias.lat + 0.5},${bias.lng + 0.5},${bias.lat - 0.5}&bounded=0` : '';
    const searchOsm = async (q) => {
      const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&q=${encodeURIComponent(q)}${vb}&limit=1`;
      const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
      if (!res.ok) return null;
      const data = await res.json();
      return data && data.length > 0 ? data[0] : null;
    };

    let item = await searchOsm(query);
    if (!item) {
      const parts = query.split(/[,;\n]+/).map(p => p.trim()).filter(Boolean);
      if (parts.length > 1) {
        item = await searchOsm(parts.slice(-2).join(', '));
      }
    }

    if (item) {
      const addr = item.address || {};
      const road = addr.road || addr.street || addr.neighbourhood || '';
      const name = item.name || road || item.display_name.split(',')[0];
      return {
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
        displayName: item.display_name,
        address: road ? `${name}, ${road}` : name,
        city: addr.city || addr.town || addr.village || addr.suburb || addr.county || 'Hyderabad',
        state: addr.state || 'Telangana',
        pincode: addr.postcode || '',
        fullAddress: item.display_name,
        toString() { return this.fullAddress || this.displayName || ''; }
      };
    }
    return null;
  } catch (err) {
    console.warn('Geocoding error:', err);
    return null;
  }
}

export async function reverseGeocode(lat, lng) {
  if (lat == null || lng == null) return null;

  // 1. Try Google Maps Geocoder if loaded
  try {
    const gRes = await reverseGeocodeGoogle(lat, lng);
    if (gRes) {
      return {
        ...gRes,
        toString() { return this.fullAddress || this.displayName || this.address || ''; }
      };
    }
  } catch (_) {}

  // 2. Fallback to Nominatim
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${lat}&lon=${lng}`;
    const res = await fetch(url, {
      headers: {
        'Accept': 'application/json'
      }
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data) {
      const addr = data.address || {};
      const road = addr.road || addr.street || addr.neighbourhood || addr.suburb || '';
      const name = addr.amenity || addr.building || road || (data.display_name ? data.display_name.split(',')[0] : 'Pinned Location');
      const cleanAddress = road && road !== name ? `${name}, ${road}` : name;
      return {
        lat: Number(lat),
        lng: Number(lng),
        address: cleanAddress,
        city: addr.city || addr.town || addr.village || addr.suburb || addr.county || 'Hyderabad',
        state: addr.state || 'Telangana',
        pincode: addr.postcode || '',
        fullAddress: data.display_name || cleanAddress,
        displayName: data.display_name || cleanAddress,
        toString() { return this.fullAddress || this.displayName || this.address || ''; }
      };
    }
    return null;
  } catch (err) {
    console.warn('Reverse geocoding error:', err);
    return null;
  }
}

// ── Demo mode helpers ────────────────────────────────────────
const MUMBAI_CENTER = { lat: 19.076, lng: 72.8777 }
export function randomNearby(center = MUMBAI_CENTER, radiusKm = 4) {
  const r = radiusKm / 111
  return {
    lat: center.lat + (Math.random() - 0.5) * r * 2,
    lng: center.lng + (Math.random() - 0.5) * r * 2,
  }
}

export const BLOOD_COLORS = {
  'A+': '#ef4444', 'A-': '#f97316',
  'B+': '#8b5cf6', 'B-': '#a78bfa',
  'AB+': '#3b82f6', 'AB-': '#60a5fa',
  'O+': '#10b981', 'O-': '#34d399',
}

export function formatEta(seconds) {
  if (!seconds) return '--:--'
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`
}

export function timeSince(dateStr) {
  const sec = Math.floor((Date.now() - new Date(dateStr)) / 1000)
  if (sec < 60) return `${sec}s ago`
  if (sec < 3600) return `${Math.floor(sec/60)}m ago`
  return `${Math.floor(sec/3600)}h ago`
}

// ── Medical Blood Compatibility Matrix ──────────────────────────
// Maps donor blood groups to recipient blood groups they can donate to
export const BLOOD_COMPATIBILITY = {
  'O-':  ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'], // Universal donor
  'O+':  ['O+', 'A+', 'B+', 'AB+'],
  'A-':  ['A-', 'A+', 'AB-', 'AB+'],
  'A+':  ['A+', 'AB+'],
  'B-':  ['B-', 'B+', 'AB-', 'AB+'],
  'B+':  ['B+', 'AB+'],
  'AB-': ['AB-', 'AB+'],
  'AB+': ['AB+'],
};

export function canDonorDonateToRecipient(donorGroup, recipientGroup) {
  if (!donorGroup || !recipientGroup) return false;
  const d = donorGroup.trim().toUpperCase();
  const r = recipientGroup.trim().toUpperCase();
  const canGiveTo = BLOOD_COMPATIBILITY[d] || [];
  return canGiveTo.includes(r);
}
