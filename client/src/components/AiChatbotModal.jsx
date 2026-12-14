import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineArrowPath,
  HiOutlineArrowRight,
  HiOutlineBolt,
  HiOutlineCalendarDays,
  HiOutlineCamera,
  HiOutlineChatBubbleLeftRight,
  HiOutlineClock,
  HiOutlineExclamationTriangle,
  HiOutlineInformationCircle,
  HiOutlineMicrophone,
  HiOutlinePaperAirplane,
  HiOutlinePhoto,
  HiOutlinePlus,
  HiOutlineShieldExclamation,
  HiOutlineSparkles,
  HiOutlineStopCircle,
  HiOutlineTrash,
  HiXMark,
} from 'react-icons/hi2';
import MovingAiAvatar from './MovingAiAvatar';
import { getSession } from '../utils/authSession.js';
import { fetchSavedAddresses } from '../utils/bookingApi.js';
import {
  AI_UI_TEXT,
  buildConversationTitle,
  compressImageForAi,
  createNewConversation,
  fetchAiStatus,
  formatRelativeTime,
  generateAiReply,
  getQuickPrompts,
  loadConversations,
  normalizeAiLang,
  saveConversations,
  sendCustomerAiMessage,
} from '../utils/aiChatbotEngine.js';
import './AiChatbotModal.css';

function renderInlineBold(line, keyPrefix) {
  const parts = String(line || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={`${keyPrefix}-b-${idx}`}>{part.slice(2, -2)}</strong>;
    }
    return <span key={`${keyPrefix}-t-${idx}`}>{part}</span>;
  });
}

function renderFormattedText(text) {
  const lines = String(text || '').split('\n');
  return lines.map((line, lineIdx) => (
    <Fragment key={`ln-${lineIdx}`}>
      {renderInlineBold(line, `ln-${lineIdx}`)}
      {lineIdx < lines.length - 1 && <br />}
    </Fragment>
  ));
}

export default function AiChatbotModal({ isOpen, onClose, panel = 'customer', launchMeta = null }) {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const session = getSession();
  const userId = session?.user?.id || session?.user?.email || 'guest';
  const userName =
    session?.user?.fullName?.split(' ')[0] || session?.user?.name?.split(' ')[0] || 'there';

  const [chatLang, setChatLang] = useState(() => normalizeAiLang(i18n?.language));
  const [conversations, setConversations] = useState(() => loadConversations(userId, 'customer'));
  const [activeId, setActiveId] = useState(
    () => loadConversations(userId, 'customer')[0]?.id || null
  );
  const [inputValue, setInputValue] = useState('');
  const [pendingImage, setPendingImage] = useState(null);
  const [imageCompressing, setImageCompressing] = useState(false);
  const [imageError, setImageError] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [isHistoryOpenMobile, setIsHistoryOpenMobile] = useState(false);
  const [aiStatus, setAiStatus] = useState(null);
  const [savedLocation, setSavedLocation] = useState(null);

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const baseInputBeforeVoiceRef = useRef('');
  const latestInputRef = useRef('');
  const wantListeningRef = useRef(false);
  const voiceHadErrorRef = useRef(false);
  const lastLaunchNonceRef = useRef(null);

  const ui = AI_UI_TEXT[chatLang] || AI_UI_TEXT.en;
  const quickPrompts = useMemo(() => getQuickPrompts(chatLang), [chatLang]);

  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }, []);

  // Sync chat language with global UI language when changed
  useEffect(() => {
    setChatLang(normalizeAiLang(i18n?.language));
  }, [i18n?.language]);

  // Reload conversations if user changes
  useEffect(() => {
    const loaded = loadConversations(userId, 'customer');
    setConversations(loaded);
    setActiveId((prev) => (loaded.some((c) => c.id === prev) ? prev : loaded[0]?.id || null));
  }, [userId]);

  // Persist conversations (saveConversations strips any image preview base64 automatically)
  useEffect(() => {
    saveConversations(userId, conversations);
  }, [userId, conversations]);

  // Fetch AI status & customer's saved default address (if any) when modal opens
  useEffect(() => {
    if (!isOpen || panel !== 'customer') return;
    fetchAiStatus()
      .then((res) => setAiStatus(res))
      .catch(() => setAiStatus(null));

    fetchSavedAddresses()
      .then((list) => {
        if (!Array.isArray(list) || list.length === 0) return;
        const chosen = list.find((a) => a.isDefault) || list[0];
        if (chosen && typeof chosen.latitude === 'number' && typeof chosen.longitude === 'number') {
          setSavedLocation({
            city: chosen.city || undefined,
            latitude: chosen.latitude,
            longitude: chosen.longitude,
          });
        } else if (chosen?.city) {
          setSavedLocation({ city: chosen.city });
        }
      })
      .catch(() => {});
  }, [isOpen, panel]);

  // Handle optional launch directives from customer pages (e.g. BrowseServices "Scan Problem Photo")
  useEffect(() => {
    if (!isOpen || !launchMeta?.nonce || lastLaunchNonceRef.current === launchMeta.nonce) return;
    lastLaunchNonceRef.current = launchMeta.nonce;
    if (launchMeta.prompt) {
      setInputValue(launchMeta.prompt);
    }
    if (launchMeta.openPhoto) {
      window.setTimeout(() => {
        fileInputRef.current?.click();
      }, 120);
    }
  }, [isOpen, launchMeta]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) || conversations[0] || null,
    [conversations, activeId]
  );

  // Scroll to bottom when messages change
  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOpen, activeConversation?.messages?.length, isThinking]);

  // Lock body scroll & handle Escape key
  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (isHistoryOpenMobile) {
          setIsHistoryOpenMobile(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, isHistoryOpenMobile, onClose]);

  // Stop voice recognition on close or unmount
  useEffect(() => {
    if (!isOpen) {
      wantListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      setIsListening(false);
    }
  }, [isOpen]);

  useEffect(
    () => () => {
      wantListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
    },
    []
  );

  // Auto-resize textarea & keep latestInputRef synced for voice typing
  useEffect(() => {
    latestInputRef.current = inputValue;
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [inputValue]);

  const stopVoiceTyping = () => {
    wantListeningRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  };

  const startRecognitionSession = (langOverride) => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('Voice typing is not supported in this browser. Please use Chrome, Edge, or Safari.');
      wantListeningRef.current = false;
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      const langMap = { hi: 'hi-IN', gu: 'gu-IN', en: 'en-IN' };
      const chosenLang = langOverride || langMap[chatLang] || 'en-IN';
      recognition.lang = chosenLang;
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      voiceHadErrorRef.current = false;
      baseInputBeforeVoiceRef.current = latestInputRef.current ? `${latestInputRef.current.trim()} ` : '';

      recognition.onstart = () => setIsListening(true);

      recognition.onresult = (event) => {
        let finalTranscript = '';
        let interimTranscript = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalTranscript += `${piece} `;
          } else {
            interimTranscript += piece;
          }
        }
        const combined = `${baseInputBeforeVoiceRef.current}${finalTranscript}${interimTranscript}`.trimStart();
        latestInputRef.current = combined;
        setInputValue(combined);
      };

      recognition.onerror = (event) => {
        const err = event?.error;
        if (err === 'language-not-supported' && chosenLang !== 'en-IN') {
          recognition.onend = null;
          recognitionRef.current = null;
          startRecognitionSession('en-IN');
          return;
        }
        if (err === 'no-speech') return;
        voiceHadErrorRef.current = true;
        wantListeningRef.current = false;
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          setVoiceError('Microphone access was denied. Please allow mic permission in your browser.');
        } else if (err === 'audio-capture') {
          setVoiceError('No microphone found or mic is in use by another app.');
        } else if (err === 'network') {
          setVoiceError('Voice recognition needs internet access in Chrome/Edge/Safari.');
        } else if (err !== 'aborted') {
          setVoiceError('Could not capture voice clearly. Please try again.');
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        if (wantListeningRef.current && !voiceHadErrorRef.current) {
          window.setTimeout(() => {
            if (wantListeningRef.current) startRecognitionSession(chosenLang);
          }, 150);
        } else {
          setIsListening(false);
        }
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      wantListeningRef.current = false;
      setVoiceError('Unable to start microphone.');
      setIsListening(false);
    }
  };

  const toggleVoiceTyping = () => {
    setVoiceError('');
    if (isListening || wantListeningRef.current) {
      stopVoiceTyping();
      return;
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setVoiceError('Microphone requires HTTPS or localhost.');
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('Voice typing is not supported in this browser. Please use Chrome, Edge, or Safari.');
      return;
    }

    // Start SpeechRecognition synchronously inside the click gesture (no getUserMedia race/lock)
    wantListeningRef.current = true;
    startRecognitionSession();
  };

  const handleImageSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageError('');
    setImageCompressing(true);
    try {
      const compressed = await compressImageForAi(file);
      setPendingImage(compressed);
    } catch (err) {
      setImageError(err?.message || 'Unable to process selected photo.');
    } finally {
      setImageCompressing(false);
    }
  };

  const handleNewChat = () => {
    const fresh = createNewConversation('customer');
    setConversations((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setIsHistoryOpenMobile(false);
    setInputValue('');
    setPendingImage(null);
    setImageError('');
    textareaRef.current?.focus();
  };

  const handleSelectConversation = (id) => {
    setActiveId(id);
    setIsHistoryOpenMobile(false);
  };

  const handleDeleteConversation = (e, id) => {
    e.stopPropagation();
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== id);
      if (filtered.length === 0) {
        const fresh = createNewConversation('customer');
        setActiveId(fresh.id);
        return [fresh];
      }
      if (activeId === id) {
        setActiveId(filtered[0].id);
      }
      return filtered;
    });
  };

  const sendMessage = async (overrideText, retryImage = null) => {
    const text = String(overrideText ?? inputValue).trim();
    const imageToSend = retryImage || pendingImage;
    if ((!text && !imageToSend) || isThinking || imageCompressing) return;

    if (isListening) stopVoiceTyping();

    const targetId = activeConversation?.id;
    if (!targetId) return;

    const priorHistory = (activeConversation?.messages || [])
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.isError)
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    const userMsg = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      text: text || (chatLang === 'hi' ? 'इस फोटो की जांच करें' : chatLang === 'gu' ? 'આ ફોટોની તપાસ કરો' : 'Please analyze this photo'),
      ...(imageToSend
        ? {
            imagePreviewUrl: imageToSend.previewDataUrl,
            imageMeta: { fileName: imageToSend.fileName, sizeKb: imageToSend.sizeKb },
          }
        : {}),
      timestamp: Date.now(),
    };

    if (!retryImage) {
      setInputValue('');
      setPendingImage(null);
    }
    setVoiceError('');
    setImageError('');

    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.id !== targetId) return conv;
        const isFirst = conv.messages.length === 0;
        return {
          ...conv,
          title: isFirst ? buildConversationTitle(text || imageToSend?.fileName) : conv.title,
          updatedAt: Date.now(),
          messages: [...conv.messages, userMsg],
        };
      })
    );

    setIsThinking(true);
    try {
      const apiRes = await sendCustomerAiMessage({
        message: text,
        history: priorHistory,
        language: chatLang,
        location: savedLocation,
        image: imageToSend,
      });

      if (apiRes?.quota) {
        setAiStatus((prev) => ({
          ...(prev || {}),
          ...apiRes.quota,
          modelConfigured: apiRes.provider === 'gemini' ? true : prev?.modelConfigured,
        }));
      }

      const aiMsg = {
        id: `msg_${Date.now()}_a`,
        role: 'assistant',
        text: apiRes.replyText,
        photoAnalysis: apiRes.photoAnalysis || null,
        recommendations: Array.isArray(apiRes.recommendations) ? apiRes.recommendations : [],
        actions: Array.isArray(apiRes.actions) ? apiRes.actions : [],
        provider: apiRes.provider || 'gemini',
        fallbackNotice: apiRes.fallbackNotice || null,
        quotaExhausted: Boolean(apiRes.quotaExhausted),
        timestamp: Date.now(),
      };

      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== targetId) return conv;
          return {
            ...conv,
            updatedAt: Date.now(),
            messages: [...conv.messages, aiMsg],
          };
        })
      );
    } catch (err) {
      const isRateLimit = err?.status === 429;
      const offline = generateAiReply(text, { userName, language: chatLang });
      const errMsg = {
        id: `msg_${Date.now()}_a`,
        role: 'assistant',
        text: isRateLimit ? err.message : offline.text,
        actions: offline.actions || [],
        fallbackNotice: isRateLimit
          ? 'Rate limit reached — please wait a minute before sending another message.'
          : err?.message || 'Backend AI temporarily unreachable.',
        isError: true,
        retryPayload: { text, hasPhoto: Boolean(imageToSend) },
        timestamp: Date.now(),
      };
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== targetId) return conv;
          return {
            ...conv,
            updatedAt: Date.now(),
            messages: [...conv.messages, errMsg],
          };
        })
      );
    } finally {
      setIsThinking(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleActionClick = (path) => {
    onClose();
    navigate(path);
  };

  // Strictly customer-only assistant
  if (!isOpen || panel !== 'customer') return null;

  const avatarState = isListening ? 'listening' : isThinking ? 'thinking' : 'idle';
  const messages = activeConversation?.messages || [];

  return (
    <div
      className="sc-ai-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="ServeCircle AI Assistant"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sc-ai-shell">
        {isHistoryOpenMobile && (
          <div
            className="sc-ai-history-scrim"
            onClick={() => setIsHistoryOpenMobile(false)}
            aria-hidden="true"
          />
        )}

        {/* ── Left Sidebar: Chat History ── */}
        <aside className={`sc-ai-sidebar${isHistoryOpenMobile ? ' open' : ''}`} aria-label={ui.chatHistory}>
          <div className="sc-ai-sidebar-head">
            <div className="sc-ai-sidebar-title">
              <HiOutlineClock />
              <span>{ui.chatHistory}</span>
            </div>
            <button
              type="button"
              className="sc-ai-sidebar-close-mobile"
              onClick={() => setIsHistoryOpenMobile(false)}
              aria-label="Close history"
            >
              <HiXMark />
            </button>
          </div>

          <button type="button" className="sc-ai-new-chat-btn" onClick={handleNewChat}>
            <HiOutlinePlus />
            <span>{ui.newChat}</span>
          </button>

          <div className="sc-ai-history-list">
            {conversations.map((conv) => {
              const isActive = conv.id === activeConversation?.id;
              const lastMsg = conv.messages[conv.messages.length - 1];
              return (
                <div
                  key={conv.id}
                  role="button"
                  tabIndex={0}
                  className={`sc-ai-history-item${isActive ? ' active' : ''}`}
                  onClick={() => handleSelectConversation(conv.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectConversation(conv.id);
                    }
                  }}
                >
                  <div className="sc-ai-history-item-icon">
                    <HiOutlineChatBubbleLeftRight />
                  </div>
                  <div className="sc-ai-history-item-body">
                    <div className="sc-ai-history-item-title">{conv.title}</div>
                    <div className="sc-ai-history-item-meta">
                      <span>{lastMsg ? `${conv.messages.length} msgs` : 'Empty'}</span>
                      <span>·</span>
                      <span>{formatRelativeTime(conv.updatedAt)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="sc-ai-history-del"
                    aria-label={`Delete ${conv.title}`}
                    title="Delete chat"
                    onClick={(e) => handleDeleteConversation(e, conv.id)}
                  >
                    <HiOutlineTrash />
                  </button>
                </div>
              );
            })}
          </div>
        </aside>

        {/* ── Right Main Workspace ── */}
        <section className="sc-ai-main">
          <header className="sc-ai-header">
            <div className="sc-ai-header-left">
              <button
                type="button"
                className="sc-ai-header-btn sc-ai-history-toggle"
                onClick={() => setIsHistoryOpenMobile(true)}
                aria-label="Open chat history"
                title={ui.history}
              >
                <HiOutlineClock />
                <span className="sc-ai-hide-xs">{ui.history}</span>
              </button>

              <div className="sc-ai-brand">
                <MovingAiAvatar size={48} state={avatarState} />
                <div className="sc-ai-brand-copy">
                  <div className="sc-ai-brand-name">
                    <span>{ui.brand}</span>
                    <span className="sc-ai-badge">
                      <HiOutlineSparkles /> {ui.badge}
                    </span>
                  </div>
                  <div className={`sc-ai-status sc-ai-status--${avatarState}`}>
                    <span className="sc-ai-status-dot" />
                    <span>
                      {isListening
                        ? ui.statusListening
                        : isThinking
                        ? ui.statusThinking
                        : ui.statusIdle}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="sc-ai-header-actions">
              <button
                type="button"
                className="sc-ai-header-btn sc-ai-new-mobile"
                onClick={handleNewChat}
                aria-label={ui.newChat}
                title={ui.newChat}
              >
                <HiOutlinePlus />
              </button>
              <button
                type="button"
                className="sc-ai-header-btn sc-ai-close-btn"
                onClick={onClose}
                aria-label="Close AI chat"
                title="Close"
              >
                <HiXMark />
              </button>
            </div>
          </header>

          {/* Messages Stream */}
          <div className="sc-ai-messages">
            {messages.length === 0 ? (
              <div className="sc-ai-welcome">
                <MovingAiAvatar size={88} state={avatarState} />
                <h3>{ui.welcomeTitle(userName)}</h3>
                <p>{ui.welcomeSub}</p>

                <button
                  type="button"
                  className="sc-ai-photo-cta"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <HiOutlineCamera />
                  <span>{ui.uploadPhoto}</span>
                </button>
                <span className="sc-ai-photo-hint">{ui.photoHint}</span>

                <div className="sc-ai-quick-grid">
                  {quickPrompts.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      className="sc-ai-quick-chip"
                      onClick={() => sendMessage(item.prompt)}
                    >
                      <HiOutlineSparkles />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`sc-ai-msg-row sc-ai-msg-row--${msg.role === 'user' ? 'user' : 'assistant'}`}
                  >
                    <div className="sc-ai-msg-bubble">
                      {msg.imagePreviewUrl && (
                        <img
                          src={msg.imagePreviewUrl}
                          alt={msg.imageMeta?.fileName || 'Uploaded issue'}
                          className="sc-ai-user-img"
                        />
                      )}
                      {!msg.imagePreviewUrl && msg.imageMeta?.fileName && (
                        <div className="sc-ai-img-meta-chip">
                          <HiOutlinePhoto />
                          <span>{msg.imageMeta.fileName}</span>
                        </div>
                      )}

                      {msg.fallbackNotice && (
                        <div className="sc-ai-notice-pill">
                          <HiOutlineInformationCircle />
                          <span>
                            <strong>{ui.fallbackBannerPrefix}</strong> {msg.fallbackNotice}
                          </span>
                        </div>
                      )}

                      {msg.photoAnalysis?.safetyWarning && (
                        <div className="sc-ai-safety-card" role="alert">
                          <div className="sc-ai-safety-title">
                            <HiOutlineShieldExclamation />
                            <span>{ui.safetyTitle}</span>
                          </div>
                          <p>{msg.photoAnalysis.safetyWarning}</p>
                        </div>
                      )}

                      <div className="sc-ai-msg-text">{renderFormattedText(msg.text)}</div>

                      {/* Structured Photo Assessment Card */}
                      {msg.photoAnalysis && (
                        <div className="sc-ai-analysis-card">
                          <div className="sc-ai-analysis-head">
                            <span className="sc-ai-analysis-title">{ui.photoAnalysisTitle}</span>
                            <span className={`sc-ai-clarity-pill clarity-${msg.photoAnalysis.clarity?.toLowerCase()}`}>
                              {ui.clarityLabels[msg.photoAnalysis.clarity] || msg.photoAnalysis.clarity}
                            </span>
                          </div>

                          {Array.isArray(msg.photoAnalysis.visibleObservations) &&
                            msg.photoAnalysis.visibleObservations.length > 0 && (
                              <div className="sc-ai-analysis-sec">
                                <strong>{ui.observationsLabel}:</strong>
                                <ul>
                                  {msg.photoAnalysis.visibleObservations.map((obs, idx) => (
                                    <li key={idx}>{obs}</li>
                                  ))}
                                </ul>
                              </div>
                            )}

                          {Array.isArray(msg.photoAnalysis.possibleCauses) &&
                            msg.photoAnalysis.possibleCauses.length > 0 && (
                              <div className="sc-ai-analysis-sec">
                                <strong>{ui.causesLabel}:</strong>
                                <ul>
                                  {msg.photoAnalysis.possibleCauses.map((cause, idx) => (
                                    <li key={idx}>{cause}</li>
                                  ))}
                                </ul>
                              </div>
                            )}

                          {msg.photoAnalysis.uncertaintyNote && (
                            <p className="sc-ai-analysis-note">{msg.photoAnalysis.uncertaintyNote}</p>
                          )}

                          {Array.isArray(msg.photoAnalysis.clarificationQuestions) &&
                            msg.photoAnalysis.clarificationQuestions.length > 0 && (
                              <div className="sc-ai-analysis-sec">
                                <strong>{ui.questionsLabel}:</strong>
                                <div className="sc-ai-clarify-chips">
                                  {msg.photoAnalysis.clarificationQuestions.map((q, idx) => (
                                    <button
                                      key={idx}
                                      type="button"
                                      className="sc-ai-clarify-chip"
                                      onClick={() => sendMessage(q)}
                                    >
                                      {q}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                        </div>
                      )}

                      {/* Backend-Verified Service Recommendation Cards */}
                      {Array.isArray(msg.recommendations) && msg.recommendations.length > 0 && (
                        <div className="sc-ai-rec-list">
                          {msg.recommendations.map((rec) => (
                            <div
                              key={rec.slug}
                              className={`sc-ai-rec-card${rec.relationType === 'related' ? ' is-related' : ''}`}
                            >
                              <div className="sc-ai-rec-top">
                                <div>
                                  <span className="sc-ai-rec-tag">
                                    {rec.relationType === 'related' ? ui.relatedTag : ui.primaryTag} · {rec.categoryName}
                                  </span>
                                  <h4 className="sc-ai-rec-name">{rec.displayName || rec.name}</h4>
                                </div>
                                <div className="sc-ai-rec-price">
                                  <span className="sc-ai-rec-price-main">₹{rec.userStandardTotal}</span>
                                  {rec.discountPct > 0 && rec.userStandardTotal < rec.standardPrice && (
                                    <span className="sc-ai-rec-price-sub">₹{rec.standardPrice}</span>
                                  )}
                                  <span className="sc-ai-rec-price-lbl">{ui.estTotal}</span>
                                </div>
                              </div>

                              {rec.reason && <p className="sc-ai-rec-reason">{rec.reason}</p>}

                              <div className="sc-ai-rec-pills">
                                {!rec.canAccessService ? (
                                  <span className="sc-ai-mode-pill locked">
                                    <HiOutlineExclamationTriangle /> {ui.planLockedBadge}
                                  </span>
                                ) : (
                                  <>
                                    {rec.ultraFastUnlocked ? (
                                      <span className="sc-ai-mode-pill fast">
                                        <HiOutlineBolt /> {ui.ultraFastBadge}
                                      </span>
                                    ) : rec.allowFast ? (
                                      <span className="sc-ai-mode-pill fast">
                                        <HiOutlineBolt /> {ui.fastBadge}
                                      </span>
                                    ) : null}
                                    {rec.allowAdvance && (
                                      <span className="sc-ai-mode-pill advance">
                                        <HiOutlineCalendarDays />{' '}
                                        {rec.allowFast ? ui.advanceBadge : ui.advanceOnlyBadge}
                                      </span>
                                    )}
                                  </>
                                )}
                                {rec.isEmergencyEligible && (
                                  <span className="sc-ai-mode-pill emergency">
                                    <HiOutlineShieldExclamation /> {ui.emergencyBadge}
                                  </span>
                                )}
                                <span className="sc-ai-mode-pill neutral">
                                  ~{rec.estimatedDurationMin} min
                                </span>
                              </div>

                              <div className="sc-ai-rec-footer">
                                <span className="sc-ai-rec-base">
                                  {ui.stdBase}: ₹{rec.standardPrice} ({rec.planCode})
                                </span>
                                <button
                                  type="button"
                                  className="sc-ai-book-btn"
                                  onClick={() => handleActionClick(rec.bookingUrl)}
                                >
                                  <span>{ui.bookNow}</span>
                                  <HiOutlineArrowRight />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {Array.isArray(msg.actions) && msg.actions.length > 0 && (
                        <div className="sc-ai-msg-actions">
                          {msg.actions.map((act) => (
                            <button
                              key={act.path}
                              type="button"
                              className="sc-ai-action-pill"
                              onClick={() => handleActionClick(act.path)}
                            >
                              {act.label} →
                            </button>
                          ))}
                        </div>
                      )}

                      {msg.isError && msg.retryPayload?.text && !msg.retryPayload?.hasPhoto && (
                        <div className="sc-ai-msg-actions">
                          <button
                            type="button"
                            className="sc-ai-action-pill"
                            onClick={() => sendMessage(msg.retryPayload.text)}
                          >
                            <HiOutlineArrowPath /> {ui.retry}
                          </button>
                        </div>
                      )}

                      <div className="sc-ai-msg-time">
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  </div>
                ))}

                {isThinking && (
                  <div className="sc-ai-msg-row sc-ai-msg-row--assistant">
                    <div className="sc-ai-msg-bubble sc-ai-typing-bubble" aria-live="polite">
                      <span className="sc-ai-typing-icon" aria-hidden="true">
                        <HiOutlineSparkles />
                      </span>
                      <div className="sc-ai-typing-dots" aria-hidden="true">
                        <span className="sc-ai-typing-dot" />
                        <span className="sc-ai-typing-dot" />
                        <span className="sc-ai-typing-dot" />
                      </div>
                      <span className="sc-ai-typing-label">{ui.statusThinking}</span>
                    </div>
                  </div>
                )}
              </>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Voice / Image / Error Banner */}
          {(isListening || voiceError || imageError) && (
            <div className={`sc-ai-voice-banner${voiceError || imageError ? ' error' : ''}`}>
              {imageError ? (
                <span>{imageError}</span>
              ) : voiceError ? (
                <span>{voiceError}</span>
              ) : (
                <>
                  <span className="sc-ai-voice-pulse" />
                  <span>{ui.statusListening}</span>
                </>
              )}
            </div>
          )}

          {/* Pending Image Preview Strip */}
          {pendingImage && (
            <div className="sc-ai-img-preview-strip">
              <img src={pendingImage.previewDataUrl} alt="Selected upload" />
              <div className="sc-ai-img-preview-info">
                <strong>{pendingImage.fileName}</strong>
                <span>{pendingImage.sizeKb} KB · Ready to analyze</span>
              </div>
              <button
                type="button"
                className="sc-ai-img-preview-rm"
                onClick={() => setPendingImage(null)}
                aria-label="Remove photo"
              >
                <HiXMark />
              </button>
            </div>
          )}

          {/* Bottom Composer (Photo + Typing + Mic + Send) */}
          <footer className="sc-ai-composer">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sc-ai-file-input"
              onChange={handleImageSelected}
              aria-hidden="true"
              tabIndex={-1}
            />

            <div className={`sc-ai-input-wrap${isListening ? ' listening' : ''}`}>
              <button
                type="button"
                className="sc-ai-attach-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={isThinking || imageCompressing}
                aria-label={ui.uploadPhoto}
                title={ui.uploadPhoto}
              >
                <HiOutlineCamera />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                className="sc-ai-textarea"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={isListening ? ui.placeholderListening : ui.placeholder}
                aria-label="Message ServeCircle AI"
              />

              <div className="sc-ai-composer-btns">
                <button
                  type="button"
                  className={`sc-ai-mic-btn${isListening ? ' active' : ''}`}
                  onClick={toggleVoiceTyping}
                  aria-label={isListening ? 'Stop voice typing' : 'Start voice typing'}
                  title={
                    speechSupported
                      ? isListening
                        ? 'Stop voice typing'
                        : 'Voice typing (Mic)'
                      : 'Voice typing not supported in this browser'
                  }
                >
                  {isListening ? <HiOutlineStopCircle /> : <HiOutlineMicrophone />}
                </button>

                <button
                  type="button"
                  className="sc-ai-send-btn"
                  onClick={() => sendMessage()}
                  disabled={(!inputValue.trim() && !pendingImage) || isThinking || imageCompressing}
                  aria-label="Send message"
                  title="Send"
                >
                  <HiOutlinePaperAirplane />
                </button>
              </div>
            </div>

            <div className="sc-ai-footer-meta">
              <span>{ui.disclaimer}</span>
              {aiStatus && typeof aiStatus.remainingDailyRequests === 'number' && (
                <span className="sc-ai-quota-pill">
                  {ui.quotaLeft(aiStatus.remainingDailyRequests, aiStatus.remainingDailyPhotos)}
                </span>
              )}
            </div>
          </footer>
        </section>
      </div>
    </div>
  );
}
