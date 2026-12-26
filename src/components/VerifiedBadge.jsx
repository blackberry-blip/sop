/**
 * Crisp Instagram-style scalloped blue verified checkmark badge for staff with
 * an active Verified Work Passport on Churmuri Task.
 */
export default function VerifiedBadge({
  size = 16,
  title = 'Verified Work Passport',
  className = '',
}) {
  return (
    <span
      className={`wp-verified-badge ${className}`}
      title={title}
      aria-label={title}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M12 1.6l2.38 1.72 2.93-.14.95 2.78 2.46 1.6-.88 2.8.88 2.8-2.46 1.6-.95 2.78-2.93-.14L12 22.4l-2.38-1.72-2.93.14-.95-2.78-2.46-1.6.88-2.8-.88-2.8 2.46-1.6.95-2.78 2.93.14L12 1.6z"
          fill="#0095F6"
          stroke="#ffffff"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          d="M8.5 12.2l2.35 2.35 4.8-5.1"
          stroke="#ffffff"
          strokeWidth="2.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
