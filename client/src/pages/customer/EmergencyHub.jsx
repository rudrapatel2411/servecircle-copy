import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineBolt,
  HiOutlineExclamationTriangle,
  HiOutlineMagnifyingGlass,
  HiOutlineXMark,
  HiOutlineArrowLeft,
  HiOutlineWrench,
  HiOutlineKey,
  HiOutlineFire,
  HiOutlineBuildingOffice,
  HiOutlineTruck,
  HiOutlineHeart,
  HiOutlineShieldExclamation,
  HiOutlineMapPin,
  HiOutlinePhone,
  HiOutlineCheckCircle,
} from 'react-icons/hi2';
import { AlertBanner, GlassCard, PrimaryButton, IconTile } from '../../components/ui';
import {
  createCustomerBooking,
  fetchSavedAddresses,
  reverseGeocodeLocation,
  searchLocationAddress,
} from '../../utils/bookingApi';
import { getSmartBrowserLocation } from '../../utils/geolocationHelper';
import '../Dashboard.css';
import './CustomerPages.css';

const emergencyPresets = [
  {
    id: 'leakage',
    name: 'Major Water Leakage / Flood',
    description: 'Burst pipelines, overflowing overhead tanks, or active bathroom floods.',
    iconComponent: HiOutlineWrench,
    service: 'Water Leakage Plumber',
    catalogSlug: 'plumbing-fix',
    price: 399,
    actionNeeded: 'Close the main washroom control valve immediately.',
    tone: 'bad'
  },
  {
    id: 'short-circuit',
    name: 'Short Circuit / Sparking Wire',
    description: 'Electrical spark noises, burning plastic smell, or total room blackout.',
    iconComponent: HiOutlineBolt,
    service: 'Electrical Emergency Specialist',
    catalogSlug: 'electrician-visit',
    price: 349,
    actionNeeded: 'Flip the main circuit breaker (MCB) switch to OFF immediately.',
    tone: 'bad'
  },
  {
    id: 'locked-out',
    name: 'Home Locked Out / Key Stuck',
    description: 'Keys lost, lock barrel jammed, or children locked inside a room.',
    iconComponent: HiOutlineKey,
    service: 'Emergency Locksmith',
    catalogSlug: 'locksmith-pro',
    price: 499,
    actionNeeded: 'Do not attempt to force the handle. Wait for locksmith tools.',
    tone: 'warn'
  },
  {
    id: 'gas-leak',
    name: 'LPG Gas & Exhaust Emergency',
    description: 'Pungent sulfur gas odor near stove, pipe, or kitchen exhaust hood.',
    iconComponent: HiOutlineFire,
    service: 'Gas Line & Kitchen Emergency Tech',
    catalogSlug: 'chimney-service',
    price: 549,
    actionNeeded: 'Open all windows immediately. Do NOT turn on any light switches.',
    tone: 'bad'
  },
  {
    id: 'roof-collapse',
    name: 'Severe Roof Leak & Structural Risk',
    description: 'Heavy ceiling water ingress, plaster cracking, or structural damp collapse.',
    iconComponent: HiOutlineBuildingOffice,
    service: 'Civil Waterproofing & Structure Expert',
    catalogSlug: 'waterproofing',
    price: 999,
    actionNeeded: 'Evacuate the affected room/area immediately and stay away from load-bearing beams.',
    tone: 'bad'
  },
  {
    id: 'vehicle-breakdown',
    name: 'Roadside Vehicle Breakdown',
    description: 'Car/bike battery dead, starter failure, or urgent roadside stall.',
    iconComponent: HiOutlineTruck,
    service: 'On-Demand Emergency Mechanic',
    catalogSlug: 'battery-jumpstart',
    price: 499,
    actionNeeded: 'Park the vehicle safely on the shoulder, turn on hazard lights, and wait in a safe area.',
    tone: 'warn'
  },
  {
    id: 'medical-first-aid',
    name: 'Immediate Paramedic First Aid',
    description: 'Minor household burns, sprains, high fever spikes, or emergency dressing assistance.',
    iconComponent: HiOutlineHeart,
    service: 'Home Paramedic Attendant',
    catalogSlug: 'nurse-home-care',
    price: 599,
    actionNeeded: 'Apply basic first aid if trained, keep the patient calm, and do not self-medicate.',
    tone: 'bad'
  },
  {
    id: 'animal-removal',
    name: 'Emergency Pest / Stray Hazard',
    description: 'Dangerous wasp/hornet nests, snakes, or urgent residential pest intrusion.',
    iconComponent: HiOutlineShieldExclamation,
    service: 'Verified Emergency Pest & Safety Expert',
    catalogSlug: 'pest-control',
    price: 799,
    actionNeeded: 'Keep a safe distance, do not disturb the hazard, and isolate from a closed room.',
    tone: 'warn'
  }
];

const presetKeyMap = {
  'leakage': 'leakage',
  'short-circuit': 'shortCircuit',
  'locked-out': 'lockedOut',
  'gas-leak': 'gasLeak',
  'roof-collapse': 'roofCollapse',
  'vehicle-breakdown': 'breakdown',
  'medical-first-aid': 'medical',
  'animal-removal': 'animal'
};

const EmergencyHub = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const getPresetName = (preset) => t(`emergencyHub.presets.${presetKeyMap[preset.id]}.name`, preset.name);
  const getPresetDesc = (preset) => t(`emergencyHub.presets.${presetKeyMap[preset.id]}.desc`, preset.description);
  const getPresetAction = (preset) => t(`emergencyHub.presets.${presetKeyMap[preset.id]}.action`, preset.actionNeeded);
  const getPresetService = (preset) => t(`emergencyHub.presets.${presetKeyMap[preset.id]}.service`, preset.service);

  const [searchQuery, setSearchQuery] = useState('');
  const [activePreset, setActivePreset] = useState(null);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [locLoading, setLocLoading] = useState(false);
  const [locNote, setLocNote] = useState('');
  const [locError, setLocError] = useState('');
  const [addressSearch, setAddressSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [emergencyLoc, setEmergencyLoc] = useState({
    address: '',
    city: '',
    latitude: null,
    longitude: null,
  });
  const [issueNote, setIssueNote] = useState('');
  const [payMode, setPayMode] = useState('CASH_DEMO');
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState('');

  useEffect(() => {
    fetchSavedAddresses().then(setSavedAddresses).catch(() => setSavedAddresses([]));
  }, []);

  const detectGpsForEmergency = async () => {
    setLocLoading(true);
    setLocError('');
    setLocNote('Detecting your current location...');
    try {
      const gps = await getSmartBrowserLocation({ onStatus: setLocNote });
      try {
        const rev = await reverseGeocodeLocation(gps.latitude, gps.longitude);
        const formatted = [rev.houseNumber, rev.streetArea, rev.city, rev.state, rev.pinCode]
          .filter(Boolean)
          .join(', ');
        setEmergencyLoc({
          address: formatted || `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)}`,
          city: rev.city || rev.state || 'Local City',
          latitude: gps.latitude,
          longitude: gps.longitude,
        });
        setLocNote(`Live GPS locked (±${gps.accuracyMeters}m)`);
      } catch {
        setEmergencyLoc((prev) => ({
          address: prev.address || `GPS (${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)})`,
          city: prev.city || 'Detected Area',
          latitude: gps.latitude,
          longitude: gps.longitude,
        }));
        setLocNote('GPS coordinates locked — enter area/city if needed.');
      }
    } catch (err) {
      setLocNote('');
      setLocError(err.message || 'Could not auto-detect GPS. Pick a saved address or search below.');
    } finally {
      setLocLoading(false);
    }
  };

  const handleBookEmergency = (preset) => {
    setActivePreset(preset);
    setIssueNote(`${getPresetName(preset)}: ${getPresetDesc(preset)}`);
    setSubmitErr('');
    setSearchResults([]);
    if (!emergencyLoc.latitude && !emergencyLoc.address) {
      detectGpsForEmergency();
    }
  };

  const handleSearchAddress = async () => {
    if (!addressSearch.trim() || addressSearch.trim().length < 3) return;
    setLocLoading(true);
    setLocError('');
    try {
      const list = await searchLocationAddress(addressSearch.trim());
      setSearchResults(list);
      if (list.length === 0) setLocError('No matching location found — try adding city name.');
    } catch (err) {
      setLocError(err.message || 'Location search failed');
    } finally {
      setLocLoading(false);
    }
  };

  const handleSubmitEmergencyDispatch = async (e) => {
    e.preventDefault();
    if (!activePreset) return;
    if (!emergencyLoc.address.trim() || !emergencyLoc.city.trim()) {
      setSubmitErr('Please tap Detect GPS, pick a saved address, or enter street + city.');
      return;
    }
    setSubmitting(true);
    setSubmitErr('');
    try {
      const res = await createCustomerBooking({
        serviceSlugOrId: activePreset.catalogSlug || 'electrician-visit',
        bookingMode: 'FAST',
        isEmergency: true,
        emergencyScenario: getPresetName(activePreset),
        serviceTier: 'standard',
        preferredPaymentMode: payMode,
        city: emergencyLoc.city.trim(),
        address: emergencyLoc.address.trim(),
        addressConfirmed: true,
        ...(typeof emergencyLoc.latitude === 'number' && typeof emergencyLoc.longitude === 'number'
          ? { latitude: emergencyLoc.latitude, longitude: emergencyLoc.longitude }
          : {}),
        problemDescription: (issueNote || getPresetName(activePreset)).trim(),
        serviceRequirements: {},
        requirementsDelta: 0,
        idempotencyKey: `emg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      navigate(`/customer/live-tracking/${res.booking.id}`, { replace: true });
    } catch (err) {
      setSubmitErr(err.message || 'Could not submit emergency request.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredPresets = emergencyPresets.filter((p) =>
    getPresetName(p).toLowerCase().includes(searchQuery.toLowerCase()) ||
    getPresetDesc(p).toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="page-content" style={{ minHeight: '92vh' }}>
      <Link to="/customer/services" className="sb gl sm sz-s" style={{ textDecoration: 'none', marginBottom: '16px' }}>
        <HiOutlineArrowLeft /> Back to Directory
      </Link>

      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '8px' }}>
          <IconTile icon={HiOutlineExclamationTriangle} tone="er" />
          <div>
            <h2 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.6rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)', margin: 0, letterSpacing: '-0.02em' }}>
              Emergency Services Hub
            </h2>
            <p style={{ fontSize: '0.88rem', color: 'var(--ink-2, #4E5F85)', margin: 0, marginTop: '2px' }}>
              Instant priority dispatch — under 15 minute guaranteed response
            </p>
          </div>
        </div>
      </div>

      {/* SEARCH BAR (.fw.sk) */}
      <div className="fw sk" style={{ borderRadius: '9999px', marginBottom: '24px' }}>
        <HiOutlineMagnifyingGlass className="ti" style={{ color: 'var(--primary, #1646D6)' }} />
        <input
          type="text"
          className="fld"
          placeholder="Search emergency services..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Clear"
            className="xb"
          >
            <HiOutlineXMark size={15} />
          </button>
        )}
      </div>

      {/* Preset Grid Selection */}
      <GlassCard style={{ padding: '24px', marginBottom: '24px' }}>
        <h3 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.18rem', color: 'var(--ink)', fontWeight: 700, marginBottom: '20px' }}>
          {t('emergencyHub.selectScenario', 'Select Your Emergency Scenario to Book Instantly')}
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))', gap: '20px' }}>
          {filteredPresets.length === 0 && (
            <div style={{ textAlign: 'center', padding: '24px', color: 'var(--ink3)', gridColumn: '1 / -1' }}>
              No emergency services match your search.
            </div>
          )}
          {filteredPresets.map((preset) => (
            <div
              key={preset.id}
              onClick={() => handleBookEmergency(preset)}
              className="glass is-clickable"
              style={{
                padding: '22px',
                borderRadius: '24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px'
              }}
            >
              <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
                <IconTile icon={preset.iconComponent} tone={preset.tone} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h4 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.05rem', fontWeight: 700, color: 'var(--ink)', margin: '0 0 4px 0' }}>
                    {getPresetName(preset)}
                  </h4>
                  <p style={{ fontSize: '0.8rem', color: 'var(--ink2)', margin: 0, lineHeight: 1.45 }}>
                    {getPresetDesc(preset)}
                  </p>
                </div>
              </div>

              <div className="sunken" style={{ padding: '12px 14px', marginTop: 'auto', borderColor: 'rgba(214, 94, 88, 0.25)' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--status-danger-text)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px' }}>
                  Immediate Action:
                </div>
                <p style={{ fontSize: '0.78rem', color: 'var(--ink2)', margin: 0, fontWeight: 500, lineHeight: 1.4 }}>
                  {getPresetAction(preset)}
                </p>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px', paddingTop: '12px', borderTop: '1px solid rgba(22, 70, 214, 0.08)' }}>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--ink)', fontFamily: 'Outfit, sans-serif' }}>
                  ₹{preset.price}
                </div>
                <PrimaryButton
                  emergency={true}
                  size="s"
                >
                  Dispatch Now →
                </PrimaryButton>
              </div>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* 1-Step Express Emergency Dispatch Modal (Directly to Admin) */}
      {activePreset && (
        <div
          role="dialog"
          aria-modal="true"
          className="ov"
          style={{ padding: '16px' }}
        >
          <form
            onSubmit={handleSubmitEmergencyDispatch}
            className="gl gl-modal"
            style={{
              width: '100%',
              maxWidth: '540px',
              maxHeight: '92dvh',
              overflowY: 'auto',
              borderRadius: '28px',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
              <div>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#E0352B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Direct Admin Emergency Dispatch
                </span>
                <h3 style={{ margin: '2px 0 0', fontSize: '1.22rem', fontWeight: 800, color: 'var(--navy, #0B1E4F)' }}>
                  {getPresetName(activePreset)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActivePreset(null)}
                aria-label="Close"
                className="sb gl sm"
                style={{ width: '34px', height: '34px', minWidth: '34px', minHeight: '34px', padding: 0, borderRadius: '50%' }}
              >
                <HiOutlineXMark size={16} />
              </button>
            </div>

            {/* Safety First Banner + 112 Emergency SOS */}
            <AlertBanner
              tone="er"
              title="Immediate Safety Step"
              message={getPresetAction(activePreset)}
              action={
                <a
                  href="tel:112"
                  className="pb sos sz-s"
                  style={{ textDecoration: 'none' }}
                >
                  <HiOutlinePhone /> Dial 112
                </a>
              }
            />

            {/* Express 1-Click Location */}
            <div className="sk" style={{ padding: '14px', borderRadius: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.84rem', color: 'var(--navy, #0B1E4F)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <HiOutlineMapPin style={{ color: 'var(--primary, #1646D6)' }} /> Location for Nearest Worker *
                </strong>
                <button
                  type="button"
                  onClick={detectGpsForEmergency}
                  disabled={locLoading}
                  className="sb gl sm sz-s"
                >
                  {locLoading ? 'Detecting...' : 'Detect Live GPS'}
                </button>
              </div>

              {savedAddresses.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {savedAddresses.slice(0, 3).map((sa) => (
                    <button
                      key={sa.id}
                      type="button"
                      className="chip gl sm"
                      onClick={() => {
                        setEmergencyLoc({
                          address: sa.formattedAddress || `${sa.streetArea || ''}, ${sa.city || ''}`,
                          city: sa.city || '',
                          latitude: sa.latitude,
                          longitude: sa.longitude,
                        });
                        setLocNote(`Using saved address: ${sa.label || sa.city}`);
                        setLocError('');
                      }}
                    >
                      {sa.label || 'Saved'} · {sa.city}
                    </button>
                  ))}
                </div>
              )}

              {locNote && (
                <div style={{ fontSize: '0.78rem', color: '#1F6A4A', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <HiOutlineCheckCircle /> {locNote}
                </div>
              )}
              {locError && (
                <div style={{ fontSize: '0.78rem', color: '#9A5B13', fontWeight: 600 }}>{locError}</div>
              )}

              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Search area/society (e.g. Airport Road, Bhavnagar)"
                  value={addressSearch}
                  onChange={(e) => setAddressSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSearchAddress();
                    }
                  }}
                />
                <button type="button" onClick={handleSearchAddress} disabled={locLoading} className="sb gl sm sz-s">
                  Find
                </button>
              </div>

              {searchResults.length > 0 && (
                <div className="gl gl-static sc-search-popover" style={{ maxHeight: '140px', overflowY: 'auto', borderRadius: '14px', padding: '4px', zIndex: 870 }}>
                  {searchResults.map((sr, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setEmergencyLoc({
                          address: sr.displayName || `${sr.streetArea}, ${sr.city}`,
                          city: sr.city || sr.state || 'Local City',
                          latitude: sr.latitude,
                          longitude: sr.longitude,
                        });
                        setSearchResults([]);
                        setLocNote('Location pinned from search.');
                      }}
                      className="rw"
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        padding: '8px 12px',
                        border: 0,
                        background: 'transparent',
                        fontSize: '0.76rem',
                        cursor: 'pointer',
                      }}
                    >
                      {sr.displayName}
                    </button>
                  ))}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(140px, 100%), 1fr))', gap: '8px' }}>
                <input
                  type="text"
                  className="input-field"
                  placeholder="House / Street / Landmark *"
                  value={emergencyLoc.address}
                  onChange={(e) => setEmergencyLoc((prev) => ({ ...prev, address: e.target.value }))}
                />
                <input
                  type="text"
                  className="input-field"
                  placeholder="City *"
                  value={emergencyLoc.city}
                  onChange={(e) => setEmergencyLoc((prev) => ({ ...prev, city: e.target.value }))}
                />
              </div>
            </div>

            {/* Brief Description */}
            <div>
              <label className="lb">
                Short Emergency Note (Optional edit)
              </label>
              <input
                type="text"
                className="input-field"
                value={issueNote}
                onChange={(e) => setIssueNote(e.target.value)}
                placeholder="Quick details for Admin & responding worker..."
              />
            </div>

            {/* Payment Preference + Base Fee */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', paddingTop: '4px' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { id: 'CASH_DEMO', label: 'Cash' },
                  { id: 'UPI_DEMO', label: 'UPI' },
                  { id: 'WALLET_DEMO', label: 'Wallet' },
                ].map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPayMode(pm.id)}
                    className={`chip gl sm ${payMode === pm.id ? 'active' : ''}`}
                  >
                    {pm.label}
                  </button>
                ))}
              </div>
              <div style={{ fontWeight: 800, fontSize: '1.05rem', color: 'var(--navy, #0B1E4F)' }}>
                Priority Base: ₹{activePreset.price}
              </div>
            </div>

            {submitErr && <AlertBanner tone="er" message={submitErr} />}

            <button
              type="submit"
              disabled={submitting}
              className="pb sos"
              style={{ width: '100%' }}
            >
              {submitting ? 'Sending Straight to Admin Hub...' : 'Confirm & Dispatch Emergency Now'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default EmergencyHub;
