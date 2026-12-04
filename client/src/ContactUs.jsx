import React from 'react';

function ArrowLeft({ size = 16, ...props }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M19 12H5 M12 19l-7-7 7-7" />
    </svg>
  );
}

const contactChannels = [
  {
    label: 'Enterprise Email Support',
    mark: '@',
    status: 'contact@ourstartupfreelancer.com',
    href: 'mailto:contact@ourstartupfreelancer.com',
    detail: 'Company registration, verification and platform enquiries.',
  },
  {
    label: 'Dedicated Telephone Helpline',
    mark: '+91',
    status: '+91 94248 71885',
    href: 'tel:+919424871885',
    detail: 'The same public contact number listed on the OSF website.',
  },
  {
    label: 'Corporate Office Address',
    mark: 'OSF',
    status: 'India',
    detail: 'Our Startup Freelancer, India.',
  },
];

export default function ContactUs({ onBack }) {
  return (
    <section className="form-wrap wide">
      {onBack && (
        <div style={{ marginBottom: '20px' }}>
          <button className="btn btn-outline btn-sm" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>Back</span>
          </button>
        </div>
      )}

      <div className="eyebrow">OSF SUPPORT & ASSISTANCE</div>
      <h2>Contact Us</h2>
      <p className="page-lead">
        Contact OSF using the public channels listed on our website.
      </p>

      <div className="alert alert-info" role="status">
        <div>
          <strong>Choose how to reach us</strong>
          <p style={{ margin: '4px 0 0', fontSize: '14.3px', color: 'var(--text-secondary)' }}>
            Email opens your mail application and phone opens your calling application. This page does not submit an automated contact form.
          </p>
        </div>
      </div>

      <div className="contact-grid">
        {contactChannels.map(({ label, mark, status, detail, href }) => (
          <article className="contact-card" key={label}>
            <div className="contact-card-icon" aria-hidden="true">
              {mark}
            </div>
            <div className="contact-card-info">
              <h4>{label}</h4>
              {href?<a className="contact-status-tag" href={href}>{status}</a>:<span className="contact-status-tag">{status}</span>}
              <p style={{ margin: '8px 0 0', fontSize: '13.8px', color: 'var(--text-secondary)', lineHeight: '1.45' }}>
                {detail}
              </p>
            </div>
          </article>
        ))}
      </div>

    </section>
  );
}
