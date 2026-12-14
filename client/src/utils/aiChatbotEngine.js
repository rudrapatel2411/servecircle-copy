import { requestApi } from './authSession.js';

const STORAGE_PREFIX = 'servecircle_ai_chats_v1_';
const MAX_UPLOAD_BYTES = 1_572_864; // 1.5 MB decoded target
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function getChatStorageKey(userId) {
  return `${STORAGE_PREFIX}${userId || 'guest'}`;
}

export function createNewConversation(panel = 'customer') {
  const now = Date.now();
  return {
    id: `chat_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Conversation',
    createdAt: now,
    updatedAt: now,
    panel,
    messages: [],
  };
}

export function loadConversations(userId, panel = 'customer') {
  try {
    const raw = localStorage.getItem(getChatStorageKey(userId));
    if (!raw) return [createNewConversation(panel)];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [createNewConversation(panel)];
    }
    return parsed;
  } catch {
    return [createNewConversation(panel)];
  }
}

/**
 * Persists conversation history in localStorage WITHOUT storing uploaded image base64 payloads.
 * Only lightweight metadata (`imageMeta: { fileName, sizeKb }`) is retained.
 */
export function saveConversations(userId, conversations) {
  try {
    const trimmed = conversations.slice(0, 30).map((conv) => ({
      ...conv,
      messages: Array.isArray(conv.messages)
        ? conv.messages.slice(-40).map((m) => {
            if (!m.imagePreviewUrl) return m;
            const { imagePreviewUrl, ...rest } = m;
            void imagePreviewUrl;
            return rest;
          })
        : [],
    }));
    localStorage.setItem(getChatStorageKey(userId), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildConversationTitle(text) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Photo Diagnosis';
  return cleaned.length > 36 ? `${cleaned.slice(0, 36)}...` : cleaned;
}

export function formatRelativeTime(timestamp) {
  if (!timestamp) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const d = new Date(timestamp);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function normalizeAiLang(rawLang) {
  const code = String(rawLang || 'en').slice(0, 2).toLowerCase();
  if (code === 'hi') return 'hi';
  if (code === 'gu') return 'gu';
  return 'en';
}

export const AI_UI_TEXT = {
  en: {
    brand: 'ServeCircle AI',
    badge: 'Live Catalog',
    statusIdle: 'Customer Assistant · EN / हिं / ગુ',
    statusThinking: 'Thinking...',
    statusListening: 'Listening to your voice...',
    welcomeTitle: (name) => `Hi ${name}, how can I help today?`,
    welcomeSub:
      'Describe any home problem in English, Hindi, or Gujarati — or upload a photo for visual issue detection and verified service matches.',
    placeholder: 'Ask in English, Hindi or Gujarati, or attach a photo...',
    placeholderListening: 'Listening... speak now',
    uploadPhoto: 'Upload Photo',
    photoHint: 'JPG, PNG or WebP · max 1.5 MB · analyzed in memory & not saved',
    newChat: 'New Chat',
    history: 'History',
    chatHistory: 'Chat History',
    bookNow: 'Book This Service',
    primaryTag: 'Recommended',
    relatedTag: 'Related Service',
    fastBadge: 'FAST',
    advanceOnlyBadge: 'ADVANCE Only',
    advanceBadge: 'ADVANCE',
    ultraFastBadge: 'Ultra FAST',
    emergencyBadge: 'Emergency Eligible',
    planLockedBadge: 'Upgrade Required',
    photoAnalysisTitle: 'Visual Assessment (Not a Confirmed Diagnosis)',
    clarityLabels: {
      CLEAR: 'Clear View',
      UNCLEAR: 'Unclear Photo',
      NOT_A_SERVICE_ISSUE: 'Outside Service Scope',
    },
    observationsLabel: 'Visible observations',
    causesLabel: 'Possible causes',
    questionsLabel: 'Clarifying questions (tap to answer)',
    safetyTitle: 'Safety Warning',
    fallbackBannerPrefix: 'Fallback mode:',
    retry: 'Retry',
    quotaLeft: (req, photos) => `${req} chats · ${photos} photos left today`,
    disclaimer: 'Prices & eligibility are verified from the live ServeCircle database. Diagnostic photos are not stored.',
    estTotal: 'Your est. total',
    stdBase: 'Base',
  },
  hi: {
    brand: 'ServeCircle AI',
    badge: 'लाइव कैटलॉग',
    statusIdle: 'कस्टमर असिस्टेंट · EN / हिं / ગુ',
    statusThinking: 'Thinking...',
    statusListening: 'आपकी आवाज़ सुन रहे हैं...',
    welcomeTitle: (name) => `नमस्ते ${name}, आज क्या मदद चाहिए?`,
    welcomeSub:
      'अपनी समस्या हिंदी, इंग्लिश या गुजराती में लिखें — या फोटो अपलोड करें ताकि सही ServeCircle सेवा सुझाई जा सके।',
    placeholder: 'हिंदी, इंग्लिश या गुजराती में लिखें, या फोटो जोड़ें...',
    placeholderListening: 'सुन रहे हैं... अब बोलिए',
    uploadPhoto: 'फोटो अपलोड',
    photoHint: 'JPG, PNG या WebP · अधिकतम 1.5 MB · फोटो डेटाबेस में सेव नहीं होती',
    newChat: 'नई चैट',
    history: 'इतिहास',
    chatHistory: 'चैट इतिहास',
    bookNow: 'यह सेवा बुक करें',
    primaryTag: 'सुझाई गई सेवा',
    relatedTag: 'संबंधित सेवा',
    fastBadge: 'FAST',
    advanceOnlyBadge: 'केवल ADVANCE',
    advanceBadge: 'ADVANCE',
    ultraFastBadge: 'Ultra FAST',
    emergencyBadge: 'इमरजेंसी उपलब्ध',
    planLockedBadge: 'प्लान अपग्रेड आवश्यक',
    photoAnalysisTitle: 'विज़ुअल जांच (पक्का निदान नहीं)',
    clarityLabels: {
      CLEAR: 'स्पष्ट फोटो',
      UNCLEAR: 'अस्पष्ट फोटो',
      NOT_A_SERVICE_ISSUE: 'सेवा से बाहर',
    },
    observationsLabel: 'फोटो में दिख रही बातें',
    causesLabel: 'संभावित कारण',
    questionsLabel: 'स्पष्ट करने के लिए प्रश्न (टैप करें)',
    safetyTitle: 'सुरक्षा चेतावनी',
    fallbackBannerPrefix: 'फ़ॉलबैक मोड:',
    retry: 'फिर प्रयास करें',
    quotaLeft: (req, photos) => `आज बाकी: ${req} चैट · ${photos} फोटो`,
    disclaimer: 'कीमत और पात्रता लाइव ServeCircle डेटाबेस से सत्यापित हैं। फोटो सेव नहीं की जातीं।',
    estTotal: 'आपका अनुमानित कुल',
    stdBase: 'बेस',
  },
  gu: {
    brand: 'ServeCircle AI',
    badge: 'લાઈવ કેટલોગ',
    statusIdle: 'કસ્ટમર આસિસ્ટન્ટ · EN / हिं / ગુ',
    statusThinking: 'Thinking...',
    statusListening: 'તમારો અવાજ સાંભળી રહ્યા છીએ...',
    welcomeTitle: (name) => `નમસ્તે ${name}, આજે શું મદદ જોઈએ?`,
    welcomeSub:
      'તમારી સમસ્યા ગુજરાતી, હિન્દી કે અંગ્રેજીમાં લખો — અથવા ફોટો અપલોડ કરો અને યોગ્ય ServeCircle સેવા જાણો.',
    placeholder: 'ગુજરાતી, હિન્દી કે અંગ્રેજીમાં લખો, અથવા ફોટો ઉમેરો...',
    placeholderListening: 'સાંભળી રહ્યા છીએ... બોલો',
    uploadPhoto: 'ફોટો અપલોડ',
    photoHint: 'JPG, PNG અથવા WebP · વધુમાં વધુ 1.5 MB · ફોટો સેવ થતો નથી',
    newChat: 'નવી ચેટ',
    history: 'હિસ્ટ્રી',
    chatHistory: 'ચેટ હિસ્ટ્રી',
    bookNow: 'આ સેવા બુક કરો',
    primaryTag: 'સૂચવેલ સેવા',
    relatedTag: 'સંબંધિત સેવા',
    fastBadge: 'FAST',
    advanceOnlyBadge: 'ફક્ત ADVANCE',
    advanceBadge: 'ADVANCE',
    ultraFastBadge: 'Ultra FAST',
    emergencyBadge: 'ઇમરજન્સી ઉપલબ્ધ',
    planLockedBadge: 'પ્લાન અપગ્રેડ જરૂરી',
    photoAnalysisTitle: 'વિઝ્યુઅલ તપાસ (ખાતરીપૂર્વક નિદાન નથી)',
    clarityLabels: {
      CLEAR: 'સ્પષ્ટ ફોટો',
      UNCLEAR: 'અસ્પષ્ટ ફોટો',
      NOT_A_SERVICE_ISSUE: 'સેવા બહારનો ફોટો',
    },
    observationsLabel: 'ફોટોમાં દેખાતી બાબતો',
    causesLabel: 'શક્ય કારણો',
    questionsLabel: 'સ્પષ્ટતા માટે પ્રશ્નો (ટેપ કરો)',
    safetyTitle: 'સુરક્ષા ચેતવણી',
    fallbackBannerPrefix: 'ફોલબેક મોડ:',
    retry: 'ફરી પ્રયત્ન કરો',
    quotaLeft: (req, photos) => `આજે બાકી: ${req} ચેટ · ${photos} ફોટો`,
    disclaimer: 'કિંમત અને પાત્રતા લાઈવ ServeCircle ડેટાબેઝથી ચકાસાય છે. ફોટા સેવ થતા નથી.',
    estTotal: 'તમારો અંદાજિત કુલ',
    stdBase: 'બેઝ',
  },
};

export function getQuickPrompts(lang = 'en') {
  const code = normalizeAiLang(lang);
  if (code === 'hi') {
    return [
      { label: 'AC ठंडा नहीं कर रहा', prompt: 'मेरा AC ठंडा नहीं कर रहा और पानी टपक रहा है। कौन सी सेवा बुक करूँ?' },
      { label: 'प्लान और कीमत', prompt: 'FREE, PLUS, PRO और ULTRA प्लान में क्या फर्क है और वारंटी कितनी मिलती है?' },
      { label: 'मेरी बुकिंग / वॉलेट', prompt: 'मेरा वर्तमान प्लान, वॉलेट बैलेंस और कोई सक्रिय बुकिंग बताओ।' },
      { label: '₹199 विज़िटिंग फीस नियम', prompt: '₹199 विज़िटिंग फीस कब लगती है और OTP का क्या नियम है?' },
    ];
  }
  if (code === 'gu') {
    return [
      { label: 'AC ઠંડુ નથી થતું', prompt: 'મારું AC ઠંડુ નથી થતું અને પાણી ટપકે છે. કઈ સેવા બુક કરું?' },
      { label: 'પ્લાન અને વોરંટી', prompt: 'FREE, PLUS, PRO અને ULTRA પ્લાનમાં શું તફાવત છે અને વોરંટી કેટલી મળે?' },
      { label: 'મારું વોલેટ / બુકિંગ', prompt: 'મારો હાલનો પ્લાન, વોલેટ બેલેન્સ અને સક્રિય બુકિંગ બતાવો.' },
      { label: '₹199 વિઝિટિંગ ફી નિયમ', prompt: '₹199 વિઝિટિંગ ફી ક્યારે લાગે અને OTP નો નિયમ શું છે?' },
    ];
  }
  return [
    { label: 'AC not cooling', prompt: 'My split AC is not cooling well and water is dripping. Which service should I book?' },
    { label: 'Plans & FAST mode', prompt: 'Compare FREE, PLUS, PRO and ULTRA plans, FAST eligibility and warranty rules.' },
    { label: 'My plan & wallet', prompt: 'Check my current subscription plan, wallet balance, pending due and recent bookings.' },
    { label: '₹199 fee & OTP rules', prompt: 'When does the ₹199 visiting fee apply and how does Start OTP verification work?' },
  ];
}

export const QUICK_PROMPTS = getQuickPrompts('en');

/**
 * Compresses a selected image client-side into JPEG/PNG/WebP <= 1.5 MB for fast, free-tier multimodal analysis.
 */
export async function compressImageForAi(file) {
  if (!file) throw new Error('No file selected.');
  const mime = String(file.type || '').toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.includes(mime)) {
    throw new Error('Please upload a JPG, PNG, or WebP photo.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Selected file is too large (max 12 MB raw upload).');
  }

  const readAsDataUrl = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read selected photo.'));
      reader.readAsDataURL(blob);
    });

  const originalDataUrl = await readAsDataUrl(file);

  const loadImage = (src) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode this image file.'));
      img.src = src;
    });

  const img = await loadImage(originalDataUrl);
  const maxSide = 1024;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > maxSide || height > maxSide) {
    const ratio = Math.min(maxSide / width, maxSide / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas compression unavailable in this browser.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  let outputMime = mime === 'image/png' && file.size < 450_000 ? 'image/png' : 'image/jpeg';
  let quality = 0.82;
  let dataUrl = canvas.toDataURL(outputMime, quality);

  // Iteratively lower JPEG quality if still > ~1.45 MB decoded
  const approxBytes = (url) => {
    const b64 = url.split(',')[1] || '';
    return Math.floor((b64.length * 3) / 4);
  };

  while (approxBytes(dataUrl) > MAX_UPLOAD_BYTES && quality > 0.4) {
    outputMime = 'image/jpeg';
    quality -= 0.14;
    dataUrl = canvas.toDataURL(outputMime, quality);
  }

  if (approxBytes(dataUrl) > MAX_UPLOAD_BYTES) {
    throw new Error('Photo is still larger than 1.5 MB after compression. Please pick a smaller image.');
  }

  const base64Data = dataUrl.split(',')[1] || '';
  return {
    mimeType: outputMime,
    base64Data,
    previewDataUrl: dataUrl,
    fileName: String(file.name || 'photo.jpg').slice(0, 80),
    sizeKb: Math.max(1, Math.round(approxBytes(dataUrl) / 1024)),
  };
}

export async function fetchAiStatus() {
  return requestApi('/api/ai/status');
}

export async function sendCustomerAiMessage({ message, history = [], language = 'en', location = null, image = null }) {
  const payload = {
    message: String(message || '').trim(),
    language: normalizeAiLang(language),
    history: history.slice(-10).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      text: String(m.text || '').slice(0, 1400),
    })),
    ...(location && (location.city || (typeof location.latitude === 'number' && typeof location.longitude === 'number'))
      ? {
          location: {
            ...(location.city ? { city: String(location.city).slice(0, 80) } : {}),
            ...(typeof location.latitude === 'number' ? { latitude: location.latitude } : {}),
            ...(typeof location.longitude === 'number' ? { longitude: location.longitude } : {}),
          },
        }
      : {}),
    ...(image
      ? {
          image: {
            mimeType: image.mimeType,
            base64Data: image.base64Data,
            fileName: image.fileName,
          },
        }
      : {}),
  };

  return requestApi('/api/ai/chat', {
    method: 'POST',
    body: payload,
  });
}

/**
 * Offline client-side fallback used ONLY when the Express API itself is unreachable.
 */
export function generateAiReply(userText, { userName = 'there', language = 'en' } = {}) {
  const lang = normalizeAiLang(language);
  const q = String(userText || '').toLowerCase();

  if (/(emerg|sos|urgent|short circuit|gas leak|water leak|lockout|112|turant|तुरंत|તાત્કાલિક)/.test(q)) {
    return {
      text:
        lang === 'hi'
          ? 'तुरंत इमरजेंसी के लिए **Emergency Hub** खोलें। जान के खतरे या गैस लीक/आग में तुरंत **112 / 108** कॉल करें।'
          : lang === 'gu'
          ? 'તાત્કાલિક ઇમરજન્સી માટે **Emergency Hub** ખોલો. ગેસ લીક, આગ કે મેડિકલ જોખમમાં તરત **112 / 108** કૉલ કરો.'
          : 'For urgent situations, open **Emergency Hub** to alert ServeCircle Admin Ops. For life-safety hazards, fire, gas leaks, or medical emergencies, call **112 / 108** immediately.',
      actions: [{ label: 'Emergency Hub', path: '/customer/emergency' }],
    };
  }

  return {
    text:
      lang === 'hi'
        ? `नमस्ते ${userName}, अभी सर्वर से लाइव AI कनेक्शन नहीं बन पाया। आप सीधे सेवाएँ देख सकते हैं या थोड़ी देर बाद फिर प्रयास करें।`
        : lang === 'gu'
        ? `નમસ્તે ${userName}, હાલમાં સર્વર સાથે લાઈવ AI કનેક્શન થઈ શક્યું નથી. તમે સીધી સેવાઓ જોઈ શકો છો અથવા ફરી પ્રયાસ કરો.`
        : `Hi ${userName}, I could not reach the live ServeCircle AI service right now. You can browse verified services directly or retry in a moment.`,
    actions: [
      { label: 'Browse Services', path: '/customer/services' },
      { label: 'My Bookings', path: '/customer/bookings' },
    ],
  };
}
