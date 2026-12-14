import { useEffect, useRef, useState } from 'react';
import {
  HiOutlineCheckCircle,
  HiOutlineExclamationTriangle,
  HiOutlineMagnifyingGlass,
  HiOutlineMapPin,
  HiOutlineBookmark,
} from 'react-icons/hi2';
import {
  fetchSavedAddresses,
  reverseGeocodeLocation,
  saveCustomerAddress,
  searchLocationAddress,
} from '../utils/bookingApi';
import { getSmartBrowserLocation } from '../utils/geolocationHelper';
import LocationMapPicker from './LocationMapPicker';

export const EMPTY_ADDRESS_STATE = {
  contactName: '',
  contactPhone: '',
  houseNumber: '',
  streetArea: '',
  city: '',
  state: '',
  pinCode: '',
  landmark: '',
  latitude: null,
  longitude: null,
  accuracyM: null,
  source: 'MANUAL',
  confirmed: false,
};

export function formatStructuredAddress(addr) {
  return [addr.houseNumber, addr.streetArea, addr.city, addr.state, addr.pinCode]
    .map((x) => (x || '').trim())
    .filter(Boolean)
    .join(', ');
}

export default function CustomerAddressSelector({
  value,
  onChange,
  defaultContactName = '',
  defaultContactPhone = '',
}) {
  const [mode, setMode] = useState('gps'); // 'gps' | 'manual'
  const [detecting, setDetecting] = useState(false);
  const [searching, setSearching] = useState(false);
  const [locError, setLocError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [locStatus, setLocStatus] = useState('');
  const [accuracyWarning, setAccuracyWarning] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [quickQuery, setQuickQuery] = useState('');
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [saveForFuture, setSaveForFuture] = useState(false);
  const valueRef = useRef(value);
  valueRef.current = value;
  const pinSeqRef = useRef(0);

  const autoTriggeredRef = useRef(false);

  useEffect(() => {
    fetchSavedAddresses()
      .then(setSavedAddresses)
      .catch(() => setSavedAddresses([]));
  }, []);

  useEffect(() => {
    if (
      (defaultContactName && !valueRef.current?.contactName) ||
      (defaultContactPhone && !valueRef.current?.contactPhone)
    ) {
      onChange({
        ...valueRef.current,
        contactName: valueRef.current?.contactName || defaultContactName || '',
        contactPhone: valueRef.current?.contactPhone || defaultContactPhone || '',
      });
    }
  }, [defaultContactName, defaultContactPhone]);

  useEffect(() => {
    if (autoTriggeredRef.current) return;
    if (typeof valueRef.current?.latitude === 'number' && typeof valueRef.current?.longitude === 'number') return;
    autoTriggeredRef.current = true;
    handleUseCurrentLocation();
  }, []);

  const updateField = (key, val) => {
    onChange({
      ...value,
      [key]: val,
      confirmed: false,
    });
  };

  const handleUseCurrentLocation = async () => {
    setLocError('');
    setConfirmError('');
    setAccuracyWarning('');
    setLocStatus('');
    setDetecting(true);

    try {
      const { latitude: lat, longitude: lng, accuracyMeters: acc, isCoarse } =
        await getSmartBrowserLocation({ onStatus: setLocStatus });

      if (isCoarse) {
        setAccuracyWarning(
          `Wi-Fi/network location accuracy is ~${acc}m. Verify or drag the blue pin on Google Maps to your exact doorstep.`
        );
      }

      setLocStatus('Live coordinates captured on Google Map! Resolving street address...');
      try {
        const resolved = await reverseGeocodeLocation(lat, lng);
        onChange({
          ...valueRef.current,
          houseNumber: resolved.houseNumber || valueRef.current.houseNumber || '',
          streetArea: resolved.streetArea || '',
          city: resolved.city || '',
          state: resolved.state || '',
          pinCode: resolved.pinCode || '',
          landmark: resolved.landmark || valueRef.current.landmark || '',
          latitude: lat,
          longitude: lng,
          accuracyM: acc,
          source: 'GPS',
          confirmed: false,
        });
        setLocStatus('Live location detected! Review fields or drag pin, then click "Confirm Service Address".');
      } catch {
        onChange({
          ...value,
          latitude: lat,
          longitude: lng,
          accuracyM: acc,
          source: 'GPS',
          confirmed: false,
        });
        setLocStatus('Live GPS pin locked on Google Map!');
        setAccuracyWarning(
          'Street name auto-lookup was unavailable — please type your Street/Area & City below, then click "Confirm Service Address".'
        );
      }
    } catch (geoErr) {
      setLocStatus('');
      setLocError(geoErr.message || 'Could not detect device location. Please enter your address manually.');
      if (geoErr?.permState === 'denied') {
        setMode('manual');
      }
    } finally {
      setDetecting(false);
    }
  };

  const handlePinChange = async ({ latitude, longitude }) => {
    const seq = ++pinSeqRef.current;
    setLocError('');
    setAccuracyWarning('');
    setLocStatus('Updating address for map pin...');
    onChange({
      ...valueRef.current,
      latitude,
      longitude,
      source: 'MAP_PIN',
      confirmed: false,
    });
    try {
      const resolved = await reverseGeocodeLocation(latitude, longitude);
      const latest = valueRef.current;
      if (pinSeqRef.current !== seq || latest.confirmed) return;
      onChange({
        ...latest,
        houseNumber: latest.houseNumber || resolved.houseNumber || '',
        streetArea: resolved.streetArea || latest.streetArea || '',
        city: resolved.city || latest.city || '',
        state: resolved.state || latest.state || '',
        pinCode: resolved.pinCode || latest.pinCode || '',
        landmark: latest.landmark || resolved.landmark || '',
        latitude,
        longitude,
        accuracyM: null,
        source: 'MAP_PIN',
        confirmed: false,
      });
      setLocStatus('Map pin updated. Click "Confirm Service Address" to lock this location.');
    } catch {
      if (pinSeqRef.current !== seq) return;
      setLocStatus('Map pin coordinates updated. Ensure your address fields are accurate and confirm.');
    }
  };

  const handleQuickSearch = async () => {
    const q = quickQuery.trim();
    if (q.length < 3) {
      setConfirmError('Enter at least 3 characters (e.g., Bhavnagar or your street name).');
      return;
    }
    setLocError('');
    setConfirmError('');
    setSearching(true);
    setSearchResults([]);
    try {
      const list = await searchLocationAddress(q);
      if (list.length === 0) {
        setConfirmError('No matching location found. Try adding your city name (e.g., "Kalvibid, Bhavnagar").');
      } else {
        setSearchResults(list);
      }
    } catch (err) {
      setConfirmError(err.message || 'Location search failed. Please enter your Street/Area and City below.');
    } finally {
      setSearching(false);
    }
  };

  const handleManualSearch = async () => {
    const query = formatStructuredAddress(value);
    if (query.length < 3) {
      setLocError('Enter street/area and city before resolving on map.');
      return;
    }
    setLocError('');
    setSearching(true);
    setSearchResults([]);
    try {
      const list = await searchLocationAddress(query);
      if (list.length === 0) {
        setLocError('No matching map coordinates found for that text. Refine your address or click directly on the map to drop a pin.');
      } else {
        setSearchResults(list);
      }
    } catch (err) {
      setLocError(err.message || 'Address lookup failed. Place a pin directly on the map below.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectSearchMatch = (match) => {
    onChange({
      ...value,
      houseNumber: value.houseNumber || match.houseNumber || '',
      streetArea: match.streetArea || value.streetArea || '',
      city: match.city || value.city || '',
      state: match.state || value.state || '',
      pinCode: match.pinCode || value.pinCode || '',
      landmark: value.landmark || match.landmark || '',
      latitude: match.latitude,
      longitude: match.longitude,
      accuracyM: null,
      source: 'MANUAL',
      confirmed: false,
    });
    setSearchResults([]);
    setLocStatus('Map coordinates matched! Verify details and click "Confirm Service Address".');
  };

  const handleSelectSaved = (saved) => {
    onChange({
      ...value,
      houseNumber: saved.houseNumber || '',
      streetArea: saved.streetArea || '',
      city: saved.city || '',
      state: saved.state || '',
      pinCode: saved.pinCode || '',
      landmark: saved.landmark || '',
      latitude: saved.latitude,
      longitude: saved.longitude,
      accuracyM: null,
      source: 'SAVED',
      confirmed: false,
    });
    setLocStatus(`Loaded saved "${saved.label}" address. Click "Confirm Service Address" to use it for this booking.`);
  };

  const handleConfirmAddress = async () => {
    setLocError('');
    setConfirmError('');
    let nextState = { ...value };
    let resolvedLat = nextState.latitude;
    let resolvedLng = nextState.longitude;

    // If user already has a Google Map pin but Street/City wasn't filled yet, auto-resolve from the pin
    if (
      typeof resolvedLat === 'number' &&
      typeof resolvedLng === 'number' &&
      (!(nextState.streetArea || '').trim() || !(nextState.city || '').trim())
    ) {
      setSearching(true);
      setLocStatus('Resolving address from your Google Map pin...');
      try {
        const resolved = await reverseGeocodeLocation(resolvedLat, resolvedLng);
        nextState = {
          ...nextState,
          houseNumber: nextState.houseNumber || resolved.houseNumber || '',
          streetArea: (nextState.streetArea || '').trim() || resolved.streetArea || resolved.city || '',
          city: (nextState.city || '').trim() || resolved.city || '',
          state: (nextState.state || '').trim() || resolved.state || '',
          pinCode: (nextState.pinCode || '').trim() || resolved.pinCode || '',
          landmark: (nextState.landmark || '').trim() || resolved.landmark || '',
        };
      } catch {
        // Continue to field check below
      } finally {
        setSearching(false);
      }
    }

    const contactName = (nextState.contactName || '').trim();
    const contactPhone = (nextState.contactPhone || '').replace(/\s+/g, '');
    if (contactName.length < 2) {
      setLocStatus('');
      setConfirmError('Contact Name is required (minimum 2 characters) so the worker knows who to reach.');
      return;
    }
    if (!/^[0-9+\-]{10,15}$/.test(contactPhone)) {
      setLocStatus('');
      setConfirmError('A valid 10-digit Phone Number is required so the worker can call you on arrival.');
      return;
    }

    const house = (nextState.houseNumber || '').trim();
    const street = (nextState.streetArea || '').trim();
    const city = (nextState.city || '').trim();
    if (!house || !street || !city) {
      setLocStatus('');
      setConfirmError('House / Flat / Building, Street / Area, and City are all required so the worker can find your exact address.');
      return;
    }

    // Auto-resolve manual address coordinates if user hasn't dropped a map pin yet
    if (typeof resolvedLat !== 'number' || typeof resolvedLng !== 'number') {
      setSearching(true);
      setLocStatus('Resolving map coordinates for your manual address...');
      try {
        const query = formatStructuredAddress(nextState);
        const matches = await searchLocationAddress(query);
        if (matches.length > 0) {
          resolvedLat = matches[0].latitude;
          resolvedLng = matches[0].longitude;
          nextState = {
            ...nextState,
            latitude: resolvedLat,
            longitude: resolvedLng,
            state: nextState.state || matches[0].state || '',
            pinCode: nextState.pinCode || matches[0].pinCode || '',
            source: 'MANUAL',
          };
        }
      } catch {
        // Fall through to clear map-pin prompt below
      } finally {
        setSearching(false);
      }
    }

    if (typeof resolvedLat !== 'number' || typeof resolvedLng !== 'number') {
      setLocStatus('');
      setConfirmError(
        'Could not auto-locate this address on the map. Please click once on the Google Map below to drop your exact pin, then click Confirm Service Address.'
      );
      return;
    }

    const formattedAddress = formatStructuredAddress(nextState);
    if (saveForFuture) {
      try {
        const created = await saveCustomerAddress({
          label: 'Saved',
          houseNumber: nextState.houseNumber || undefined,
          streetArea: street,
          city,
          state: nextState.state || undefined,
          pinCode: nextState.pinCode || undefined,
          landmark: nextState.landmark || undefined,
          formattedAddress,
          latitude: resolvedLat,
          longitude: resolvedLng,
        });
        setSavedAddresses((prev) => [created, ...prev]);
        setSaveForFuture(false);
      } catch {
        // Non-blocking
      }
    }

    onChange({
      ...nextState,
      confirmed: true,
    });
    setLocStatus('Service address confirmed for this booking.');
  };

  return (
    <div id="sc-address-box" style={{ padding: '16px', borderRadius: '14px', border: value.confirmed ? '2px solid #16a34a' : '1px solid #cbd5e1', background: '#fff', display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <strong style={{ fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <HiOutlineMapPin style={{ color: 'var(--blue)' }} /> Service Address (Required)
        </strong>
        {value.confirmed ? (
          <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#15803d', background: '#dcfce7', padding: '4px 10px', borderRadius: '999px' }}>
            ✓ Confirmed
          </span>
        ) : (
          <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#b45309', background: '#fef3c7', padding: '4px 10px', borderRadius: '999px' }}>
            Confirmation Needed
          </span>
        )}
      </div>

      {/* Quick 1-Tap Area / City Search (works even when PC has no GPS) */}
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
          <HiOutlineMagnifyingGlass
            size={16}
            style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: '#64748b', pointerEvents: 'none' }}
          />
          <input
            type="text"
            className="input-field"
            style={{ paddingLeft: '34px' }}
            placeholder="Search your area or city (e.g. Bhavnagar, Kalvibid)"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleQuickSearch();
              }
            }}
          />
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          disabled={searching}
          onClick={handleQuickSearch}
          style={{ flexShrink: 0 }}
        >
          {searching ? 'Searching...' : 'Search'}
        </button>
      </div>

      {searchResults.length > 0 && (
        <div
          className="gl gl-static sc-search-popover"
          style={{ borderRadius: '14px', maxHeight: '175px', overflowY: 'auto', padding: '4px' }}
        >
          {searchResults.map((m, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSelectSearchMatch(m)}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '9px 12px',
                background: 'transparent',
                border: 'none',
                borderBottom: '1px solid rgba(22, 70, 214, 0.08)',
                borderRadius: '10px',
                fontSize: '0.8rem',
                color: 'var(--ink, #0B1E4F)',
                cursor: 'pointer',
              }}
            >
              {m.formattedAddress}
            </button>
          ))}
        </div>
      )}

      {/* Mode Switch + Option A GPS Button */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={detecting}
          onClick={() => {
            setMode('gps');
            handleUseCurrentLocation();
          }}
        >
          <HiOutlineMapPin /> {detecting ? 'Detecting Live GPS...' : 'Choose My Live Location'}
        </button>
        <button
          type="button"
          className={`btn btn-sm ${mode === 'manual' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setMode('manual')}
        >
          Enter Address Manually
        </button>
      </div>

      {/* Optional Saved Addresses (explicitly clicked & confirmed only) */}
      {savedAddresses.length > 0 && (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '0.75rem', color: 'var(--ink-3)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <HiOutlineBookmark /> Saved:
          </span>
          {savedAddresses.slice(0, 4).map((sa) => (
            <button
              key={sa.id}
              type="button"
              className="btn btn-outline btn-sm"
              style={{ padding: '4px 10px', fontSize: '0.75rem' }}
              onClick={() => handleSelectSaved(sa)}
            >
              {sa.label}: {sa.city}
            </button>
          ))}
        </div>
      )}

      {locStatus && !locError && (
        <div style={{ padding: '8px 12px', borderRadius: '8px', background: '#eff6ff', color: '#1e40af', fontSize: '0.8rem' }}>
          {locStatus}
        </div>
      )}

      {accuracyWarning && (
        <div style={{ padding: '8px 12px', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.8rem' }}>
          <HiOutlineExclamationTriangle style={{ verticalAlign: 'middle' }} /> {accuracyWarning}
        </div>
      )}

      {locError && (
        <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span>{locError}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={handleUseCurrentLocation}>
            Retry GPS
          </button>
        </div>
      )}

      {/* Contact Name & Phone Number (Compulsory, editable if ordering for someone else) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px', padding: '10px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
        <div>
          <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>
            Contact Name *
          </label>
          <input
            className="input-field"
            placeholder="Full name for this service"
            value={value.contactName || ''}
            onChange={(e) => updateField('contactName', e.target.value)}
          />
        </div>
        <div>
          <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>
            Contact Phone Number *
          </label>
          <input
            type="tel"
            className="input-field"
            placeholder="10-digit mobile number"
            value={value.contactPhone || ''}
            onChange={(e) => updateField('contactPhone', e.target.value)}
          />
        </div>
      </div>

      {/* Structured Editable Address Fields */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' }}>
        <div>
          <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>
            House / Flat / Building *
          </label>
          <input
            className="input-field"
            placeholder="e.g., Flat 402, Emerald Tower"
            value={value.houseNumber}
            onChange={(e) => updateField('houseNumber', e.target.value)}
          />
        </div>
        <div>
          <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>
            Street / Area / Locality *
          </label>
          <input
            className="input-field"
            placeholder="e.g., MG Road, Indiranagar"
            value={value.streetArea}
            onChange={(e) => updateField('streetArea', e.target.value)}
          />
        </div>
        <div>
          <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>
            City *
          </label>
          <input
            className="input-field"
            placeholder="Enter city"
            value={value.city}
            onChange={(e) => updateField('city', e.target.value)}
          />
        </div>
        <div>
          <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>
            State
          </label>
          <input
            className="input-field"
            placeholder="State"
            value={value.state}
            onChange={(e) => updateField('state', e.target.value)}
          />
        </div>
        <div>
          <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>
            PIN Code
          </label>
          <input
            className="input-field"
            placeholder="6-digit PIN"
            value={value.pinCode}
            onChange={(e) => updateField('pinCode', e.target.value)}
          />
        </div>
        <div>
          <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>
            Landmark / Instructions
          </label>
          <input
            className="input-field"
            placeholder="Near park, gate code, etc."
            value={value.landmark}
            onChange={(e) => updateField('landmark', e.target.value)}
          />
        </div>
      </div>

      {/* Resolve Manual Address via Geocoding */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="btn btn-outline btn-sm" disabled={searching} onClick={handleManualSearch}>
          <HiOutlineMagnifyingGlass /> {searching ? 'Resolving...' : 'Find Address on Map'}
        </button>
        {typeof value.latitude === 'number' && typeof value.longitude === 'number' && (
          <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>
            Pin: {value.latitude.toFixed(5)}, {value.longitude.toFixed(5)}
            {value.accuracyM ? ` (±${value.accuracyM}m)` : ''}
          </span>
        )}
      </div>

      {/* Interactive Map Pin Picker */}
      <div>
        <span style={{ fontSize: '0.75rem', color: 'var(--ink-3)', display: 'block', marginBottom: '4px' }}>
          Click anywhere on the map or drag the blue pin to set your exact doorstep location:
        </span>
        <LocationMapPicker
          latitude={value.latitude}
          longitude={value.longitude}
          onPinChange={handlePinChange}
          height="210px"
        />
      </div>

      {/* Explicit Address Confirmation Action */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', borderTop: '1px solid #f1f5f9', paddingTop: '10px' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={saveForFuture}
            onChange={(e) => setSaveForFuture(e.target.checked)}
          />
          Save address for future (optional)
        </label>
        <button
          type="button"
          className={`btn btn-sm ${value.confirmed ? 'btn-outline' : 'btn-primary'}`}
          disabled={searching}
          onClick={handleConfirmAddress}
        >
          <HiOutlineCheckCircle /> {searching ? 'Locating Address...' : value.confirmed ? 'Address Confirmed' : 'Confirm Service Address'}
        </button>
      </div>
      {(confirmError || locError) && (
        <div style={{ fontSize: '0.78rem', color: '#b91c1c', fontWeight: 600 }}>
          {confirmError || locError}
        </div>
      )}
    </div>
  );
}
