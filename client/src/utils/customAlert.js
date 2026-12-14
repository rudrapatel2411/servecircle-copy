/**
 * ServeCircle Glass Modal Alert & Animated Toast System
 * Matches ServeCircle Glass UI HTML Template (.ov + .gl modal, .tc + .ts animated toast).
 */

const SVG_ICONS = {
  ok: '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/></svg>',
  er: '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4"/><path d="M10.36 3.59L2.26 17.12a1.91 1.91 0 0 0 1.64 2.87h16.21a1.91 1.91 0 0 0 1.64-2.87L13.64 3.59a1.91 1.91 0 0 0-3.28 0z"/><path d="M12 16h.01"/></svg>',
  wn: '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>',
  inf: '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 9h.01"/><path d="M11 12h1v4h1"/></svg>',
  vi: '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 5v4h4"/><path d="M4 13a8.1 8.1 0 0 0 15.5 2M20 19v-4h-4"/></svg>',
  rs: '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.75l-6.17 3.25 1.18-6.88-5-4.87 6.9-1L12 2l3.09 6.25 6.9 1-5 4.87 1.18 6.88z"/></svg>',
};

const CLOSE_SVG = '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>';

let toastContainer = null;

function ensureToastContainer() {
  if (typeof document === 'undefined') return null;
  if (toastContainer && document.body.contains(toastContainer)) return toastContainer;
  toastContainer = document.createElement('div');
  toastContainer.className = 'tc';
  toastContainer.id = 'sc-global-toast-host';
  document.body.appendChild(toastContainer);
  return toastContainer;
}

export function showGlassToast(title, message = '', tone = 'inf', durationMs = 4000) {
  const host = ensureToastContainer();
  if (!host) return;
  const resolvedTone = ['ok', 'inf', 'wn', 'er', 'vi', 'rs'].includes(tone) ? tone : 'inf';
  const el = document.createElement('div');
  el.className = `ts ${resolvedTone}`;
  el.setAttribute('role', 'status');

  const tile = document.createElement('div');
  tile.className = 'tile';
  tile.innerHTML = SVG_ICONS[resolvedTone] || SVG_ICONS.inf;

  const textWrap = document.createElement('div');
  textWrap.style.flex = '1';
  textWrap.style.minWidth = '0';

  const titleDiv = document.createElement('div');
  titleDiv.style.fontSize = '14px';
  titleDiv.style.fontWeight = '600';
  titleDiv.textContent = title;
  textWrap.appendChild(titleDiv);

  if (message) {
    const msgDiv = document.createElement('div');
    msgDiv.style.fontSize = '12.5px';
    msgDiv.style.color = 'var(--sub)';
    msgDiv.textContent = message;
    textWrap.appendChild(msgDiv);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'xb';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.innerHTML = CLOSE_SVG;

  const dismiss = () => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 350);
  };
  closeBtn.onclick = dismiss;

  el.appendChild(tile);
  el.appendChild(textWrap);
  el.appendChild(closeBtn);
  host.appendChild(el);

  while (host.children.length > 3) {
    host.firstChild?.remove();
  }
  setTimeout(dismiss, durationMs);
}

export const installCustomAlert = () => {
  if (typeof window === 'undefined') return;
  if (window.__serveCircleAlertInstalled) return;
  window.__serveCircleAlertInstalled = true;
  window.scToast = showGlassToast;

  const styleEl = document.createElement('style');
  styleEl.id = 'servecircle-custom-alert-styles';
  styleEl.innerHTML = `
    .custom-alert-overlay {
      position: fixed;
      inset: 0;
      background: rgba(227, 235, 250, 0.78);
      -webkit-backdrop-filter: blur(14px);
      backdrop-filter: blur(14px);
      z-index: 100000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.25s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .custom-alert-overlay.active {
      opacity: 1;
      pointer-events: auto;
    }
    .custom-alert-modal {
      width: 100%;
      max-width: 380px;
      border-radius: 28px;
      padding: 24px;
      text-align: center;
      background: rgba(255, 255, 255, 0.88);
      -webkit-backdrop-filter: blur(18px) saturate(150%);
      backdrop-filter: blur(18px) saturate(150%);
      border: 1px solid rgba(255, 255, 255, 0.96);
      box-shadow: 0 22px 44px -16px rgba(22, 70, 214, 0.38), 0 3px 8px rgba(11, 30, 79, 0.06), inset 0 1px 0 #fff;
      transform: scale(0.95);
      transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
      font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    }
    .custom-alert-overlay.active .custom-alert-modal {
      transform: scale(1);
    }
    .custom-alert-title {
      font-size: 16px;
      font-weight: 600;
      color: #0B1E4F;
      margin: 0 0 6px;
    }
    .custom-alert-message {
      font-size: 13.5px;
      color: #4E5F85;
      line-height: 1.5;
      margin: 0 0 18px;
      word-break: break-word;
    }
  `;
  document.head.appendChild(styleEl);

  const overlay = document.createElement('div');
  overlay.className = 'custom-alert-overlay';

  const modal = document.createElement('div');
  modal.className = 'custom-alert-modal';

  const iconBox = document.createElement('div');
  iconBox.className = 'tile tile-lg inf';
  iconBox.style.margin = '0 auto 12px';

  const titleEl = document.createElement('h3');
  titleEl.className = 'custom-alert-title';

  const messageEl = document.createElement('p');
  messageEl.className = 'custom-alert-message';

  const btn = document.createElement('button');
  btn.className = 'pb sz-s';
  btn.textContent = 'OK';
  btn.style.minWidth = '110px';

  modal.appendChild(iconBox);
  modal.appendChild(titleEl);
  modal.appendChild(messageEl);
  modal.appendChild(btn);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  const closeAlert = () => {
    overlay.classList.remove('active');
  };

  btn.addEventListener('click', closeAlert);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeAlert();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay.classList.contains('active')) {
      closeAlert();
    }
  });

  window.alert = (message) => {
    const msgStr = String(message || '');
    let tone = 'inf';
    let title = 'Notification';

    const lower = msgStr.toLowerCase();
    if (lower.includes('success') || lower.includes('complete') || lower.includes('confirmed') || lower.includes('accepted')) {
      tone = 'ok';
      title = 'Success';
    } else if (lower.includes('sos') || lower.includes('alarm') || lower.includes('emergency') || lower.includes('danger') || lower.includes('error') || lower.includes('failed')) {
      tone = 'er';
      title = 'Alert';
    } else if (lower.includes('warning') || lower.includes('attention') || lower.includes('please')) {
      tone = 'wn';
      title = 'Notice';
    }

    const cleanMessage = msgStr.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F02F}\u{1F0A0}-\u{1F0FF}]/gu, '').trim();
    iconBox.className = `tile tile-lg ${tone}`;
    iconBox.innerHTML = SVG_ICONS[tone];
    titleEl.textContent = title;
    messageEl.textContent = cleanMessage;

    overlay.classList.add('active');
    btn.focus();
  };
};

export default installCustomAlert;
