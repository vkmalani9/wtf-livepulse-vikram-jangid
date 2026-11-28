import styles from './SegmentedControl.module.css';

/**
 * @template {string} T
 * @typedef {{ value: T, label: string, icon?: import('react').ReactNode }} SegmentOption
 */

/**
 * Single-choice control rendered as a radio group, e.g. theme or date range.
 *
 * @template {string} T
 * @param {{
 *   label: string,
 *   options: SegmentOption<T>[],
 *   value: T,
 *   onChange: (value: T) => void,
 *   iconOnly?: boolean,
 * }} props
 */
export function SegmentedControl({ label, options, value, onChange, iconOnly = false }) {
  return (
    <div className={styles.group} role="radiogroup" aria-label={label}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={iconOnly ? option.label : undefined}
            title={iconOnly ? option.label : undefined}
            className={`${styles.segment} ${selected ? styles.selected : ''}`}
            onClick={() => onChange(option.value)}
          >
            {option.icon ? (
              <span className={styles.icon} aria-hidden="true">
                {option.icon}
              </span>
            ) : null}
            {iconOnly ? null : option.label}
          </button>
        );
      })}
    </div>
  );
}
