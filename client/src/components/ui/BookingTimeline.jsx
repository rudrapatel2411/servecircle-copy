import React from 'react';
import { HiOutlineCheck } from 'react-icons/hi2';

export function BookingTimeline({ steps = [], currentIndex = 0, className = '' }) {
  return (
    <div className={`tm ${className}`.trim()}>
      {steps.map((step, idx) => {
        const label = typeof step === 'string' ? step : step.label;
        const isDone = idx < currentIndex;
        const isCur = idx === currentIndex;
        const cls = ['s1', isDone ? 'dn' : '', isCur ? 'cur' : ''].filter(Boolean).join(' ');
        return (
          <div key={step.key || label || idx} className={cls}>
            <div className="dt">
              {isDone ? <HiOutlineCheck className="ti" /> : idx + 1}
            </div>
            <span>{label}</span>
          </div>
        );
      })}
    </div>
  );
}
