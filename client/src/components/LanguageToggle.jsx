import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineGlobeAlt } from 'react-icons/hi2';

const LanguageToggle = () => {
  const { i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const wrapRef = useRef(null);

  const languages = [
    { code: 'en', label: 'English' },
    { code: 'hi', label: 'हिंदी' },
    { code: 'gu', label: 'ગુજરાતી' },
  ];

  const currentLang = languages.find((l) => l.code === i18n.language) || languages[0];

  useEffect(() => {
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <div ref={wrapRef} className="sc-lang-toggle-wrap" style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="sb gl sm sz-s sc-lang-toggle-btn"
        aria-label={`Language: ${currentLang.label}`}
        aria-expanded={isOpen}
      >
        <HiOutlineGlobeAlt size={17} color="#1646D6" style={{ flexShrink: 0 }} />
        <span className="sc-lang-label-full">{currentLang.label}</span>
        <span className="sc-lang-label-short">{currentLang.code.toUpperCase()}</span>
      </button>

      {isOpen && (
        <div
          className="gl gl-static sc-dropdown-surface"
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            borderRadius: '22px',
            padding: '8px',
            minWidth: '148px',
            zIndex: 1200,
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}
        >
          {languages.map((lang) => {
            const active = i18n.language === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => {
                  i18n.changeLanguage(lang.code);
                  localStorage.setItem('servecircle_language', lang.code);
                  setIsOpen(false);
                }}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  padding: '9px 14px',
                  background: active ? 'rgba(22, 70, 214, 0.1)' : 'transparent',
                  color: active ? '#1646D6' : '#0B1E4F',
                  border: 'none',
                  borderRadius: '14px',
                  cursor: 'pointer',
                  fontWeight: active ? 700 : 500,
                  fontSize: '13px',
                  transition: 'background 0.2s, color 0.2s',
                }}
              >
                {lang.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default LanguageToggle;
