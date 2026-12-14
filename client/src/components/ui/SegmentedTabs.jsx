import React from 'react';

export function SegmentedTabs({ tabs = [], value, onChange, className = '', style = {} }) {
  return (
    <div className={`seg sk ${className}`.trim()} style={style} role="tablist">
      {tabs.map((tab) => {
        const key = tab.key ?? tab.value ?? tab.id;
        const isActive = key === value;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={isActive ? 'on' : ''}
            onClick={() => onChange && onChange(key)}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span style={{ opacity: 0.72, fontSize: '0.78em' }}>({tab.count})</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
