export function Toggle({ checked, onChange, disabled, label, pending }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={`toggle${checked ? ' on' : ''}${pending ? ' pending' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="knob" />
    </button>
  );
}

// − 2 +
export function Stepper({ value, onChange, disabled, label, pending }) {
  return (
    <span className={`stepper${pending ? ' pending' : ''}`} role="group" aria-label={label}>
      <button type="button" disabled={disabled || value < 1} aria-label={`One fewer: ${label}`} onClick={() => onChange(value - 1)}>−</button>
      <output>{value}</output>
      <button type="button" disabled={disabled || value > 98} aria-label={`One more: ${label}`} onClick={() => onChange(value + 1)}>+</button>
    </span>
  );
}
