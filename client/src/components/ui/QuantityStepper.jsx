import React from 'react';
import { HiOutlineMinus, HiOutlinePlus } from 'react-icons/hi2';

export function QuantityStepper({ value = 1, min = 1, max = 99, onChange, className = '' }) {
  return (
    <div className={`qs ${className}`.trim()}>
      <button
        type="button"
        className="gl sm"
        aria-label="Decrease"
        onClick={() => onChange && onChange(Math.max(min, Number(value) - 1))}
        disabled={Number(value) <= min}
      >
        <HiOutlineMinus className="ti" />
      </button>
      <b>{value}</b>
      <button
        type="button"
        className="gl sm"
        aria-label="Increase"
        onClick={() => onChange && onChange(Math.min(max, Number(value) + 1))}
        disabled={Number(value) >= max}
      >
        <HiOutlinePlus className="ti" />
      </button>
    </div>
  );
}
