const toneClasses = {
  neutral: 'status-banner-neutral',
  info: 'status-banner-info',
  success: 'status-banner-success',
  warning: 'status-banner-warning',
  error: 'status-banner-error',
};

export default function StatusBanner({ tone = 'neutral', children }) {
  return <div className={`status-banner ${toneClasses[tone] || toneClasses.neutral}`}>{children}</div>;
}
