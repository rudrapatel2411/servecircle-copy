import { useEffect, useRef, useState } from 'react';

/**
 * Premium holographic AI Robot Avatar with real-time optical pupil & 3D head-tilt tracking.
 * Smoothly tracks mouse cursor on desktop/laptop and touch/tap coordinates on phone.
 */
export default function MovingAiAvatar({
  size = 56,
  state = 'idle', // 'idle' | 'listening' | 'thinking'
  className = '',
}) {
  const containerRef = useRef(null);
  const headRef = useRef(null);
  const leftPupilRef = useRef(null);
  const rightPupilRef = useRef(null);
  const [isBlinking, setIsBlinking] = useState(false);

  // Target & smoothed current normalized vector (-1..1)
  const targetRef = useRef({ x: 0, y: 0 });
  const currentRef = useRef({ x: 0, y: 0 });
  const lastInteractionRef = useRef(Date.now());

  // Natural periodic eye blink
  useEffect(() => {
    let blinkTimeout;
    const scheduleBlink = () => {
      const delay = 3200 + Math.random() * 2600;
      blinkTimeout = window.setTimeout(() => {
        setIsBlinking(true);
        window.setTimeout(() => {
          setIsBlinking(false);
          scheduleBlink();
        }, 150);
      }, delay);
    };
    scheduleBlink();
    return () => window.clearTimeout(blinkTimeout);
  }, []);

  // Track pointer (mouse move on laptop, tap/touch drag on phone) + smooth rAF loop
  useEffect(() => {
    const updateTargetFromPoint = (clientX, clientY) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      const dx = clientX - cx;
      const dy = clientY - cy;
      const maxRange = Math.max(window.innerWidth, window.innerHeight) * 0.35 || 280;

      const nx = Math.max(-1, Math.min(1, dx / (maxRange * 0.55)));
      const ny = Math.max(-1, Math.min(1, dy / (maxRange * 0.55)));

      targetRef.current = { x: nx, y: ny };
      lastInteractionRef.current = Date.now();
    };

    const onPointerMove = (e) => {
      updateTargetFromPoint(e.clientX, e.clientY);
    };

    const onPointerDown = (e) => {
      updateTargetFromPoint(e.clientX, e.clientY);
    };

    const onTouch = (e) => {
      const touch = e.touches?.[0] || e.changedTouches?.[0];
      if (touch) {
        updateTargetFromPoint(touch.clientX, touch.clientY);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('touchstart', onTouch, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });

    let rafId;
    const animate = () => {
      const now = Date.now();
      // Gently drift back to subtle idle gaze if no interaction for 4.5s
      if (now - lastInteractionRef.current > 4500) {
        const t = now * 0.0012;
        targetRef.current = {
          x: Math.sin(t) * 0.22,
          y: Math.cos(t * 0.8) * 0.14,
        };
      }

      const ease = 0.14;
      currentRef.current.x += (targetRef.current.x - currentRef.current.x) * ease;
      currentRef.current.y += (targetRef.current.y - currentRef.current.y) * ease;

      const { x, y } = currentRef.current;

      // Optical pupil travel inside SVG visor sockets
      const maxPupilOffset = 4.6;
      const px = x * maxPupilOffset;
      const py = y * maxPupilOffset;

      if (leftPupilRef.current) {
        leftPupilRef.current.setAttribute('transform', `translate(${px.toFixed(2)}, ${py.toFixed(2)})`);
      }
      if (rightPupilRef.current) {
        rightPupilRef.current.setAttribute('transform', `translate(${px.toFixed(2)}, ${py.toFixed(2)})`);
      }

      // Subtle 3D head tilt toward cursor/tap
      if (headRef.current) {
        const rotY = x * 13;
        const rotX = -y * 11;
        const shiftX = x * 2.5;
        const shiftY = y * 2.5;
        headRef.current.style.transform = `perspective(520px) translate3d(${shiftX.toFixed(2)}px, ${shiftY.toFixed(2)}px, 0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
      }

      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('touchstart', onTouch);
      window.removeEventListener('touchmove', onTouch);
    };
  }, []);

  const stateClass =
    state === 'listening'
      ? 'ai-avatar--listening'
      : state === 'thinking'
        ? 'ai-avatar--thinking'
        : 'ai-avatar--idle';

  return (
    <div
      ref={containerRef}
      className={`ai-avatar-frame ${stateClass} ${className}`.trim()}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="ai-avatar-aura" />
      <span className="ai-avatar-ring ai-avatar-ring--outer" />
      <span className="ai-avatar-ring ai-avatar-ring--inner" />

      <div ref={headRef} className="ai-avatar-head">
        <svg
          viewBox="0 0 120 120"
          className="ai-avatar-svg"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="scAiShellGrad" x1="22" y1="22" x2="98" y2="104" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1E3A8A" />
              <stop offset="55%" stopColor="#0B1E4F" />
              <stop offset="100%" stopColor="#071336" />
            </linearGradient>
            <linearGradient id="scAiTrimGrad" x1="20" y1="16" x2="100" y2="100" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#60A5FA" />
              <stop offset="50%" stopColor="#4C86FF" />
              <stop offset="100%" stopColor="#1646D6" />
            </linearGradient>
            <linearGradient id="scAiVisorGrad" x1="30" y1="42" x2="90" y2="78" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0F2A6B" />
              <stop offset="100%" stopColor="#071336" />
            </linearGradient>
            <radialGradient id="scAiEyeGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#EFF6FF" />
              <stop offset="48%" stopColor="#60A5FA" />
              <stop offset="100%" stopColor="#1646D6" stopOpacity="0" />
            </radialGradient>
            <filter id="scAiNeon" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="2.1" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Antenna & Core Node */}
          <path d="M60 15V26" stroke="url(#scAiTrimGrad)" strokeWidth="3.2" strokeLinecap="round" />
          <circle
            cx="60"
            cy="13"
            r="5"
            fill={state === 'listening' ? '#36A07A' : '#4C86FF'}
            filter="url(#scAiNeon)"
          />

          {/* Side Acoustic Ear Pods */}
          <rect x="13" y="47" width="9" height="26" rx="4.5" fill="#0B1E4F" stroke="url(#scAiTrimGrad)" strokeWidth="1.8" />
          <rect x="98" y="47" width="9" height="26" rx="4.5" fill="#0B1E4F" stroke="url(#scAiTrimGrad)" strokeWidth="1.8" />

          {/* Main Titanium Head Chassis */}
          <rect
            x="22"
            y="26"
            width="76"
            height="72"
            rx="26"
            fill="url(#scAiShellGrad)"
            stroke="url(#scAiTrimGrad)"
            strokeWidth="2.4"
          />

          {/* Top Specular Highlight */}
          <path
            d="M38 32H82"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />

          {/* Optical Glass Visor */}
          <rect
            x="30"
            y="41"
            width="60"
            height="36"
            rx="15"
            fill="url(#scAiVisorGrad)"
            stroke="rgba(96, 165, 250, 0.45)"
            strokeWidth="1.5"
          />

          {/* Eyes (Blink scales Y cleanly around eye center) */}
          <g
            style={{
              transformOrigin: '60px 59px',
              transform: isBlinking ? 'scaleY(0.12)' : 'scaleY(1)',
              transition: 'transform 110ms ease',
            }}
          >
            {/* Left Socket & Moving Pupil */}
            <circle cx="45" cy="59" r="9.5" fill="rgba(76, 134, 255, 0.16)" />
            <g ref={leftPupilRef}>
              <circle cx="45" cy="59" r="6.8" fill="url(#scAiEyeGlow)" filter="url(#scAiNeon)" />
              <circle cx="45" cy="59" r="3.4" fill={state === 'listening' ? '#A7F3D0' : '#EFF6FF'} />
              <circle cx="43.5" cy="57.4" r="1.3" fill="#ffffff" />
            </g>

            {/* Right Socket & Moving Pupil */}
            <circle cx="75" cy="59" r="9.5" fill="rgba(76, 134, 255, 0.16)" />
            <g ref={rightPupilRef}>
              <circle cx="75" cy="59" r="6.8" fill="url(#scAiEyeGlow)" filter="url(#scAiNeon)" />
              <circle cx="75" cy="59" r="3.4" fill={state === 'listening' ? '#A7F3D0' : '#EFF6FF'} />
              <circle cx="73.5" cy="57.4" r="1.3" fill="#ffffff" />
            </g>
          </g>

          {/* Voice / Core Synthesizer Bar */}
          {state === 'listening' ? (
            <g filter="url(#scAiNeon)">
              <rect x="46" y="83" width="4" height="8" rx="2" fill="#36A07A" className="ai-mouth-bar ai-mouth-bar--1" />
              <rect x="53" y="81" width="4" height="12" rx="2" fill="#4C86FF" className="ai-mouth-bar ai-mouth-bar--2" />
              <rect x="60" y="82" width="4" height="10" rx="2" fill="#60A5FA" className="ai-mouth-bar ai-mouth-bar--3" />
              <rect x="67" y="83" width="4" height="8" rx="2" fill="#36A07A" className="ai-mouth-bar ai-mouth-bar--4" />
            </g>
          ) : (
            <path
              d="M49 86Q60 91 71 86"
              stroke={state === 'thinking' ? '#85A3F2' : '#60A5FA'}
              strokeWidth="2.8"
              strokeLinecap="round"
              filter="url(#scAiNeon)"
            />
          )}
        </svg>
      </div>
    </div>
  );
}
