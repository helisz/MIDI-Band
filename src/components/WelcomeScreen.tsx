import React from 'react';
import { Globe, Play } from 'lucide-react';
import { Language, TRANSLATIONS } from '../i18n/translations';
import { ACCENT_THEMES } from '../config/defaults';
import { ThemeAccentMode } from '../types/music';
import { usePresence } from '../hooks/usePresence';
import { BauhausHeadSvg } from './BauhausCharacterSvg';

interface WelcomeScreenProps {
  open: boolean;
  lang: Language;
  accentMode: ThemeAccentMode;
  onChangeLang: (lang: Language) => void;
  onStart: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  open,
  lang,
  accentMode,
  onChangeLang,
  onStart,
}) => {
  const { mounted, phase } = usePresence(open, 340);
  if (!mounted) return null;

  const t = TRANSLATIONS[lang];
  const theme = ACCENT_THEMES[accentMode];

  return (
    <div
      className={`welcome-overlay phase-${phase}`}
      role="dialog"
      aria-modal="true"
      aria-label="BAUHAUS BAND"
    >
      {/* Subtle architectural Bauhaus backdrop shapes */}
      <svg
        className="welcome-bg-svg"
        viewBox="0 0 1200 800"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <circle cx="140" cy="140" r="190" fill={theme.tertiary} opacity="0.18" />
        <rect x="920" y="-40" width="320" height="320" fill={theme.primary} opacity="0.12" />
        <polygon points="80,820 340,820 210,590" fill={theme.secondary} opacity="0.14" />
        <circle
          cx="1020"
          cy="640"
          r="150"
          fill="none"
          stroke="#171717"
          strokeWidth="2"
          strokeDasharray="16 12"
          opacity="0.12"
        />
        <line x1="0" y1="220" x2="1200" y2="220" stroke="#171717" strokeWidth="1" opacity="0.08" />
        <line x1="360" y1="0" x2="360" y2="800" stroke="#171717" strokeWidth="1" opacity="0.08" />
        <line x1="840" y1="0" x2="840" y2="800" stroke="#171717" strokeWidth="1" opacity="0.08" />
      </svg>

      <div className="welcome-poster">
        {/* Borderless Bauhaus Emblem + Eyebrow */}
        <div className="welcome-poster-bar">
          <div className="welcome-emblem" aria-hidden="true">
            <span className="b-sq" style={{ background: theme.primary }} />
            <span className="b-ci" style={{ background: theme.secondary }} />
            <span className="b-tr" style={{ borderBottomColor: theme.tertiary }} />
          </div>
          <span className="welcome-eyebrow">{t.welcomeEyebrow}</span>
        </div>

        {/* Centerpiece Band Vignette + Title */}
        <div className="welcome-poster-main">
          <div className="welcome-vignette" aria-hidden="true">
            <svg viewBox="0 0 360 148" className="welcome-vignette-svg">
              {/* Sunlit Bauhaus stage arch */}
              <rect x="0" y="0" width="360" height="148" fill="#EFE8D9" />
              <path d="M 38,148 A 142,130 0 0 1 322,148 Z" fill="#FAF6EE" stroke="#171717" strokeWidth="2" />
              <circle cx="180" cy="76" r="56" fill={theme.tertiary} opacity="0.22" />
              <rect x="26" y="20" width="22" height="22" fill={theme.primary} stroke="#171717" strokeWidth="1.6" />
              <circle cx="322" cy="34" r="13" fill={theme.secondary} stroke="#171717" strokeWidth="1.6" />
              <line x1="0" y1="126" x2="360" y2="126" stroke="#171717" strokeWidth="2" />

              {/* Trio of Bauhaus Cat & Dog Musicians */}
              <g transform="translate(94, 92) scale(0.92)">
                <BauhausHeadSvg
                  species="dog"
                  coat="arch-slate"
                  eyeStyle="glasses"
                  accessory="top-hat"
                  accentColor={theme.secondary}
                />
              </g>
              <g transform="translate(180, 84) scale(1.06)">
                <BauhausHeadSvg
                  species="cat"
                  coat="bauhaus-ivory"
                  eyeStyle="focused"
                  accessory="crown"
                  accentColor={theme.primary}
                />
              </g>
              <g transform="translate(266, 92) scale(0.92)">
                <BauhausHeadSvg
                  species="cat"
                  coat="vermilion-tabby"
                  eyeStyle="dot"
                  accessory="headphones"
                  accentColor={theme.primary}
                />
              </g>
            </svg>
          </div>

          <h1 className="welcome-headline">
            <span>{t.welcomeHeadline1}</span>
            <span className="welcome-headline-accent">{t.welcomeHeadline2}</span>
          </h1>

          <p className="welcome-sub">{t.welcomeSub}</p>

          {/* Stacked Actions: Tall Primary Start Button + Compact Language Button */}
          <div className="welcome-actions">
            <button
              type="button"
              className="welcome-start-btn"
              onClick={onStart}
            >
              <Play size={18} fill="currentColor" />
              <span>{t.welcomeStartBtn}</span>
            </button>

            <button
              type="button"
              className="welcome-lang-btn"
              onClick={() => onChangeLang(lang === 'en' ? 'zh' : 'en')}
              aria-label={t.welcomeLangLabel}
            >
              <Globe size={13} />
              <span className={lang === 'en' ? 'lang-active' : 'lang-muted'}>EN</span>
              <span className="lang-slash">/</span>
              <span className={lang === 'zh' ? 'lang-active' : 'lang-muted'}>中文</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
