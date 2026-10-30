// ── Google Maps & Google Places Autocomplete Service ──────────
let googleScriptPromise = null;

export function getStoredGoogleApiKey() {
  const localKey = typeof window !== 'undefined' ? localStorage.getItem('rp_google_maps_key') : null;
  if (localKey && localKey.trim() && localKey !== 'your_google_maps_api_key') {
    return localKey.trim();
  }

  const envKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (envKey && envKey.trim() && envKey !== 'your_google_maps_api_key') {
    return envKey.trim();
  }

  return '';
}

export function saveGoogleApiKey(key) {
  if (typeof window === 'undefined') return;
  if (key && key.trim() && key !== 'your_google_maps_api_key') {
    localStorage.setItem('rp_google_maps_key', key.trim());
    googleScriptPromise = null;
    loadGoogleMapsSDK(key.trim()).catch(() => {});
  } else {
    localStorage.removeItem('rp_google_maps_key');
  }
}

export function loadGoogleMapsSDK(apiKey) {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.google?.maps?.places) return Promise.resolve(window.google.maps);
  if (googleScriptPromise) return googleScriptPromise;

  const key = apiKey || getStoredGoogleApiKey();
  if (!key) {
    return Promise.resolve(null);
  }

  googleScriptPromise = new Promise((resolve) => {
    const existing = document.getElementById('rp-google-maps-sdk');
    if (existing) {
      if (window.google?.maps) return resolve(window.google.maps);
      existing.remove();
    }

    const script = document.createElement('script');
    script.id = 'rp-google-maps-sdk';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places&language=en`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      console.log('[GOOGLE MAPS] SDK Loaded successfully with Places API');
      resolve(window.google?.maps || null);
    };
    script.onerror = (err) => {
      console.warn('[GOOGLE MAPS] Failed to load Google Maps SDK:', err);
      googleScriptPromise = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });

  return googleScriptPromise;
}

// Auto-initialize if API key exists
if (typeof window !== 'undefined' && getStoredGoogleApiKey()) {
  loadGoogleMapsSDK().catch(() => {});
}

export async function fetchGooglePlacesSuggestions(inputQuery, contextLocation = null) {
  const query = (inputQuery || '').trim();
  if (!query || query.length < 2) return null;

  const google = await loadGoogleMapsSDK();
  if (!google?.maps?.places?.AutocompleteService) {
    return null; // Fall back to secondary geocoders
  }

  return new Promise((resolve) => {
    try {
      const service = new google.maps.places.AutocompleteService();
      const requestOptions = {
        input: query,
        componentRestrictions: { country: 'in' },
      };

      // Apply Proximity Biasing (e.g. Hyderabad coordinates)
      if (contextLocation && typeof contextLocation.lat === 'number' && typeof contextLocation.lng === 'number') {
        const centerLatLng = new google.maps.LatLng(contextLocation.lat, contextLocation.lng);
        requestOptions.location = centerLatLng;
        requestOptions.radius = 50000; // 50km radius around user/sector location
        requestOptions.origin = centerLatLng;
        if (google.maps.Circle) {
          requestOptions.locationBias = new google.maps.Circle({
            center: centerLatLng,
            radius: 50000,
          });
        }
      }

      service.getPlacePredictions(requestOptions, (predictions, status) => {
        if (
          status === google.maps.places.PlacesServiceStatus.OK &&
          Array.isArray(predictions) &&
          predictions.length > 0
        ) {
          const results = predictions.map((p) => ({
            id: `gplace-${p.place_id}`,
            placeId: p.place_id,
            title: p.structured_formatting?.main_text || p.description.split(',')[0],
            subtitle: p.description,
            address: p.structured_formatting?.main_text || p.description,
            source: 'GOOGLE_MAPS',
            type: 'google_place',
          }));
          resolve(results);
        } else {
          resolve(null);
        }
      });
    } catch (err) {
      console.warn('[GOOGLE MAPS] AutocompleteService error:', err);
      resolve(null);
    }
  });
}

export async function resolveGooglePlaceLocation(placeId) {
  const google = await loadGoogleMapsSDK();
  if (!google?.maps) return null;

  return new Promise((resolve) => {
    try {
      const geocoder = new google.maps.Geocoder();
      geocoder.geocode({ placeId }, (results, status) => {
        if (status === 'OK' && results && results[0]) {
          const res = results[0];
          const lat = res.geometry.location.lat();
          const lng = res.geometry.location.lng();
          const comps = res.address_components || [];

          let city = '';
          let state = '';
          let pincode = '';
          let route = '';
          let sublocality = '';
          let premise = '';

          for (const c of comps) {
            const types = c.types || [];
            if (types.includes('locality')) city = c.long_name;
            else if (!city && types.includes('administrative_area_level_2')) city = c.long_name;
            else if (!city && types.includes('sublocality_level_1')) city = c.long_name;

            if (types.includes('administrative_area_level_1')) state = c.long_name;
            if (types.includes('postal_code')) pincode = c.long_name;
            if (types.includes('route')) route = c.long_name;
            if (types.includes('sublocality')) sublocality = c.long_name;
            if (types.includes('premise')) premise = c.long_name;
          }

          // Build a clean, precise street address
          const streetParts = [premise, route || sublocality].filter(Boolean);
          const cleanStreet = streetParts.length > 0 ? streetParts.join(', ') : res.formatted_address.split(',')[0];

          resolve({
            lat,
            lng,
            displayName: res.formatted_address,
            city: city || 'Hyderabad',
            state: state || 'Telangana',
            pincode,
            address: cleanStreet,
            fullAddress: res.formatted_address,
          });
        } else {
          resolve(null);
        }
      });
    } catch (err) {
      console.warn('[GOOGLE MAPS] Geocoder error:', err);
      resolve(null);
    }
  });
}

export async function reverseGeocodeGoogle(lat, lng) {
  const google = await loadGoogleMapsSDK();
  if (!google?.maps?.Geocoder) return null;

  return new Promise((resolve) => {
    try {
      const geocoder = new google.maps.Geocoder();
      geocoder.geocode({ location: { lat, lng } }, (results, status) => {
        if (status === 'OK' && results && results[0]) {
          const res = results[0];
          const comps = res.address_components || [];
          let city = '', state = '', pincode = '', route = '', sublocality = '';

          for (const c of comps) {
            const types = c.types || [];
            if (types.includes('locality')) city = c.long_name;
            else if (!city && types.includes('sublocality_level_1')) city = c.long_name;
            if (types.includes('administrative_area_level_1')) state = c.long_name;
            if (types.includes('postal_code')) pincode = c.long_name;
            if (types.includes('route')) route = c.long_name;
            if (types.includes('sublocality')) sublocality = c.long_name;
          }

          resolve({
            lat,
            lng,
            displayName: res.formatted_address,
            address: [route, sublocality].filter(Boolean).join(', ') || res.formatted_address.split(',')[0],
            city,
            state,
            pincode,
            fullAddress: res.formatted_address,
          });
        } else {
          resolve(null);
        }
      });
    } catch {
      resolve(null);
    }
  });
}
