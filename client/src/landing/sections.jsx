import React, { useState } from 'react';
import {
  Counter,
  Item,
  Marquee,
  Parallax,
  Reveal,
  SplitText,
  Stagger,
  TiltCard,
  Typed,
} from './effects.jsx';
import { ShaderBackground } from './environment.jsx';
import { SplitButton, TextLink } from '../ui/Buttons.jsx';
import { Icon } from './icons.jsx';
import * as data from './data.js';

const HACK_URL = 'https://osfhackathon.in/';

const Kicker = ({ children, center }) => (
  <Reveal as="p" className={`lv-kicker${center ? ' lv-kicker-center' : ''}`}>
    {children}
  </Reveal>
);

const Photo = ({ src, alt, w, h, className = '', eager = false }) => (
  <figure className={`lv-photo ${className}`}>
    <img
      src={`/landing/${src}.webp`}
      alt={alt}
      width={w}
      height={h}
      loading={eager ? 'eager' : 'lazy'}
    />
    <span className="lv-duotone" aria-hidden="true" />
  </figure>
);

const TrustRow = ({ items }) => (
  <Stagger as="ul" className="lv-trust">
    {items.map(([icon, title, text]) => (
      <Item as="li" key={title}>
        <span className="lv-tile">
          <Icon name={icon} size={22} />
        </span>
        <h3>{title}</h3>
        <p>{text}</p>
      </Item>
    ))}
  </Stagger>
);

export function Hero() {
  return (
    <section className="lv-hero" aria-labelledby="lv-title">
      <ShaderBackground />
      <div className="lv-wrap lv-hero-grid">
        <div className="lv-hero-copy">
          <p className="lv-kicker">Our Startup Freelancer · Built in India · Open Globally</p>
          <h1 id="lv-title">
            <span className="lv-line">
              <SplitText text="India’s Platform." />
            </span>
            <span className="lv-line lv-accent-line">
              <em className="lv-serif">The World’s Talent.</em>
            </span>
          </h1>
          <p className="lv-typedline">
            Built for{' '}
            <Typed
              words={[
                'B.Tech and BCA students.',
                'self-taught developers.',
                'freelance designers.',
              ]}
              className="lv-typed-strong"
            />
          </p>
          <Reveal as="p" className="lv-lead" delay={0.15}>
            Students and freelancers across Indian campuses take on real startup challenges, prove
            their skills in verified assessments, and get shortlisted for work in India (70%) and
            with global remote teams (30%).
          </Reveal>
          <Reveal className="lv-actions" delay={0.2}>
            <SplitButton href="#opportunities" className="lv-cta-primary">
              Explore Opportunities
            </SplitButton>
            <TextLink href="#business">For companies</TextLink>
          </Reveal>
          <ul className="lv-hero-metrics" aria-label="Platform highlights">
            {data.heroStickers.map(([icon, title, text]) => (
              <li key={title} className="lv-sticker-card">
                <Icon name={icon} size={20} />
                <span>
                  <strong>{title}</strong>
                  <small>{text}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lv-hero-art">
          <Reveal delay={0.1}>
            <Photo
              src="hero-student"
              alt="Smiling young woman in a navy sweater working on a laptop in a bright co-working space"
              w={1024}
              h={1536}
              className="lv-arch lv-arch-hero"
              eager
            />
          </Reveal>
          <span className="lv-stamp">Hackathon 2026</span>
        </div>
      </div>
      <Marquee className="lv-ticker" label="OSF platform areas">
        {data.ticker.map((word) => (
          <span key={word}>{word}</span>
        ))}
        <span lang="hi" className="lv-hi">
          {data.TAGLINE}
        </span>
      </Marquee>
    </section>
  );
}

export function Journey() {
  return (
    <section
      id="journey"
      className="lv-section lv-band lv-navy lv-jaali"
      aria-labelledby="journey-title"
    >
      <div className="lv-wrap">
        <Kicker>OSF — what’s next · Something we have been building, quietly</Kicker>
        <h2 id="journey-title">
          You will not just compete.
          <br />
          <em>You will get discovered.</em>
        </h2>
        <Reveal as="p" className="lv-lead">
          India has never had a system that takes a student all the way — from learning a skill to
          landing real work. We are building exactly that.
        </Reveal>
        <div className="lv-path">
          <Stagger as="ol">
            {data.journey.map(([title, text, icon]) => (
              <Item as="li" from="pop" key={title}>
                <span className="lv-node">
                  <Icon name={icon} size={24} />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </Item>
            ))}
          </Stagger>
        </div>
        <Reveal as="blockquote" className="lv-quote">
          <p>
            A student in any city, any college — gets seen by companies that actually need their
            skills.
          </p>
          <TextLink href="#ecosystem">Explore the OSF ecosystem</TextLink>
        </Reveal>
      </div>
    </section>
  );
}

export function Ecosystem() {
  return (
    <section id="ecosystem" className="lv-section lv-white" aria-labelledby="ecosystem-title">
      <div className="lv-wrap">
        <div className="lv-head">
          <Kicker>Powered by Our Startup Freelancer</Kicker>
          <h2 id="ecosystem-title">Building India’s innovation ecosystem</h2>
          <Reveal as="p" className="lv-lead">
            College students, developers, startups and creators, from metro campuses to tier-2
            towns, brought together through events, freelance work and startup collaboration.
          </Reveal>
        </div>
        <Stagger className="lv-bento">
          <Item className="lv-bento-photo">
            <Photo
              src="student-community"
              alt="Three students smiling around one laptop at a wooden table"
              w={1536}
              h={1024}
            />
            <span className="lv-sticker">Pan-India</span>
            <p>Learn, build and grow together.</p>
          </Item>
          {data.ecosystem.map((card) => (
            <Item key={card.key} className={`lv-bento-${card.key}`}>
              <article className="lv-card lv-card-hard">
                <span className="lv-tile">
                  <Icon name={card.icon} size={24} />
                </span>
                <h3>{card.title}</h3>
                <p>{card.text}</p>
                <TextLink href={card.link}>{card.action}</TextLink>
              </article>
            </Item>
          ))}
        </Stagger>
      </div>
    </section>
  );
}

export function Workshop({ route }) {
  return (
    <section id="company-workshops" className="lv-section lv-bg" aria-labelledby="workshop-title">
      <div className="lv-wrap lv-split">
        <div>
          <Kicker>For companies &amp; organisations</Kicker>
          <h2 id="workshop-title">
            Host your own <span className="lv-mark">company workshop</span>
          </h2>
          <Reveal as="p" className="lv-lead">
            Register your organisation, create professional workshops and pass on what you know to
            the next generation.
          </Reveal>
          <Stagger as="ul" className="lv-checks">
            {data.workshop.map(([title, text]) => (
              <Item as="li" from="left" key={title}>
                <Icon name="check" size={18} />
                <span>
                  <strong>{title}</strong> {text}
                </span>
              </Item>
            ))}
          </Stagger>
          <SplitButton href="/register" onClick={route('/register')}>
            Register Your Company
          </SplitButton>
        </div>
        <Reveal from="right" className="lv-art">
          <Photo
            src="workshop-dashboard"
            alt="A speaker presenting to a seated audience beside a blank projector screen"
            w={1536}
            h={1024}
            className="lv-arch lv-arch-wide"
          />
          <span className="lv-sticker lv-sticker-corner">Simple 4-step registration</span>
        </Reveal>
      </div>
    </section>
  );
}

export function Hackathon() {
  return (
    <section
      id="hackathon"
      className="lv-section lv-band lv-lavender"
      aria-labelledby="hackathon-title"
    >
      <div className="lv-wrap">
        <div className="lv-split lv-split-wide">
          <div>
            <Kicker>Our Startup Freelancer presents</Kicker>
            <h2 id="hackathon-title" className="lv-huge">
              <SplitText text="OSF Hackathon" by="letter" /> <em>2026</em>
            </h2>
            <Reveal as="h3">National-Level Engineering &amp; Innovation Championship</Reveal>
            <Reveal as="p" className="lv-lead">
              Collaborate with a team, build a project and share your work.
            </Reveal>
          </div>
          <Parallax className="lv-art">
            <Photo
              src="hackathon-trophy"
              alt="Four students around laptops, one pointing at a screen, with an evening sky behind"
              w={1536}
              h={1024}
              className="lv-arch lv-arch-trophy"
            />
          </Parallax>
        </div>
        <dl className="lv-counts">
          {[
            [data.tracks.length, 'championship tracks'],
            [data.hackWords.length, 'things you do: build, learn, present, connect'],
            [data.hackPerks.length, 'ways to take part'],
          ].map(([value, label]) => (
            <div key={label}>
              <dt>
                <Counter value={value} />
              </dt>
              <dd>{label}</dd>
            </div>
          ))}
        </dl>
        <Stagger as="ul" className="lv-bigwords" gap={0.15}>
          {data.hackWords.map(([word, text]) => (
            <Item as="li" key={word} tabIndex={0}>
              <strong>{word}</strong>
              <span>{text}</span>
            </Item>
          ))}
        </Stagger>
      </div>
      <ul className="lv-wrap lv-tracks" aria-label="Championship tracks">
        {data.tracks.map((t) => (
          <li className="lv-chip" key={t}>
            {t}
          </li>
        ))}
      </ul>
      <div className="lv-wrap lv-split lv-split-top">
        <Stagger as="ul" className="lv-perks">
          {data.hackPerks.map(([title, text]) => (
            <Item as="li" key={title}>
              <TiltCard as="div" className="lv-perk">
                <h3>{title}</h3>
                <p>{text}</p>
              </TiltCard>
            </Item>
          ))}
        </Stagger>
        <Reveal from="right">
          <div className="lv-ticket-shadow">
            <div className="lv-ticket">
              <p className="lv-kicker">What to expect</p>
              <h3>Build &amp; Present Your Work</h3>
              <ul>
                {['Work with a team', 'Explore new ideas', 'Present a project'].map((x) => (
                  <li key={x}>
                    <Icon name="check" size={16} /> {x}
                  </li>
                ))}
              </ul>
              <SplitButton href={HACK_URL} target="_blank" rel="noopener noreferrer">
                OSF Hackathon Website
              </SplitButton>
              <small>Powered by Our Startup Freelancer evaluation systems</small>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function EventStrip() {
  return (
    <section id="event-announcement" className="lv-section lv-strip" aria-labelledby="event-title">
      <div className="lv-wrap lv-editorial">
        <p className="lv-pill">Upcoming OSF event</p>
        <h2 id="event-title">Event details coming soon</h2>
        <Reveal as="p" className="lv-lead">
          OSF is preparing an event for students and teams. The name, date and venue have not been
          announced here yet.
        </Reveal>
        <Stagger as="ul" className="lv-chiprow">
          {[
            ['people', 'For students'],
            ['building', 'For teams'],
            ['globe', 'Across India'],
          ].map(([icon, label]) => (
            <Item as="li" from="pop" key={label}>
              <Icon name={icon} size={17} /> {label}
            </Item>
          ))}
        </Stagger>
      </div>
    </section>
  );
}

export function Opportunities() {
  return (
    <section id="opportunities" className="lv-section" aria-labelledby="opportunities-title">
      <div className="lv-wrap lv-split lv-split-top">
        <div>
          <Kicker>For students, all over India</Kicker>
          <h2 id="opportunities-title">
            Real work. Real pay. <span className="lv-mark">Real opportunities.</span>
          </h2>
          <Reveal as="p" className="lv-lead">
            Take on live challenges posted by companies, prove your skills in assessments and get
            discovered, whether you study in Indore, Jaipur, Kochi or Guwahati.
          </Reveal>
        </div>
        <Stagger className="lv-stack">
          {data.opportunities.map(([icon, title, lines]) => (
            <Item key={title}>
              <article className="lv-card">
                <span className="lv-tile">
                  <Icon name={icon} size={24} />
                </span>
                <h3>{title}</h3>
                <ul>
                  {lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </article>
            </Item>
          ))}
        </Stagger>
      </div>
      <div className="lv-wrap">
        <TrustRow items={data.studentTrust} />
      </div>
    </section>
  );
}

export function Portal({ route }) {
  return (
    <section
      id="student-portal"
      className="lv-section lv-band lv-tinted"
      aria-labelledby="portal-title"
    >
      <div className="lv-wrap lv-split">
        <div>
          <Kicker>Student portal</Kicker>
          <h2 id="portal-title">Build your profile. Work on real company challenges.</h2>
          <Stagger as="ul" className="lv-checks lv-checks-two">
            {data.portalList.map((x) => (
              <Item as="li" from="left" key={x}>
                <Icon name="check" size={18} />
                <span>{x}</span>
              </Item>
            ))}
          </Stagger>
          <div className="lv-actions">
            <SplitButton href="/student/register" onClick={route('/student/register')}>
              Create student account
            </SplitButton>
            <TextLink href="/student/login" onClick={route('/student/login')}>
              Student login
            </TextLink>
          </div>
        </div>
        <Reveal from="right">
          <div className="lv-mock" aria-label="Example of the student portal" role="img">
            <div className="lv-mock-bar">
              <span>Student portal</span>
              <b>Example</b>
            </div>
            <div className="lv-mock-head">
              <span className="lv-avatar">S</span>
              <div>
                <strong>Student name</strong>
                <small>Your profile</small>
              </div>
            </div>
            <Stagger gap={0.22}>
              {[
                ['briefcase', 'Live challenge', 'Apply and start the task'],
                ['code', 'Skill assessment', 'Prove what you know'],
                ['star', 'Submission', 'Rated by the company'],
              ].map(([icon, t, s]) => (
                <Item from="right" key={t} className="lv-mock-row">
                  <span className="lv-tile">
                    <Icon name={icon} size={18} />
                  </span>
                  <div>
                    <strong>{t}</strong>
                    <small>{s}</small>
                  </div>
                  <Icon name="arrow" size={16} />
                </Item>
              ))}
            </Stagger>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Why() {
  const [open, setOpen] = useState(0);
  return (
    <section className="lv-section lv-white" aria-labelledby="why-title">
      <div className="lv-wrap lv-sidehead">
        <div className="lv-sticky">
          <Kicker>Why join the championship?</Kicker>
          <h2 id="why-title">Why OSF Hackathon?</h2>
          <Reveal as="p" className="lv-lead">
            Accelerate your engineering journey under the mentorship of Our Startup Freelancer.
          </Reveal>
          <Reveal className="lv-why-card">
            <div className="lv-card lv-why-box">
              <p className="lv-kicker">Four tracks</p>
              <ul>
                {data.tracks.map((track, i) => (
                  <li key={track}>
                    <span className="lv-tile">
                      <Icon name={['spark', 'globe', 'shield', 'code'][i]} size={16} />
                    </span>
                    {track}
                  </li>
                ))}
              </ul>
              <TextLink href={HACK_URL} target="_blank" rel="noopener noreferrer">
                OSF Hackathon Website
              </TextLink>
            </div>
          </Reveal>
        </div>
        <Stagger className="lv-accordion" gap={0.06}>
          {data.why.map(([title, text], i) => (
            <Item key={title} className={`lv-acc${open === i ? ' is-open' : ''}`}>
              <h3>
                <button
                  type="button"
                  id={`lv-acc-${i}`}
                  aria-expanded={open === i}
                  aria-controls={`lv-acc-panel-${i}`}
                  onClick={() => setOpen(open === i ? -1 : i)}
                >
                  <span className="lv-acc-num">{i + 1}</span>
                  <span>{title}</span>
                  <Icon name="plus" size={22} />
                </button>
              </h3>
              <div
                className="lv-acc-panel"
                id={`lv-acc-panel-${i}`}
                role="region"
                aria-labelledby={`lv-acc-${i}`}
              >
                <div>
                  <p>{text}</p>
                </div>
              </div>
            </Item>
          ))}
        </Stagger>
      </div>
    </section>
  );
}

export function Trust() {
  return (
    <section className="lv-section lv-band lv-navy lv-jaali" aria-labelledby="trust-title">
      <div className="lv-wrap lv-split">
        <div>
          <Kicker>Built for India’s freelancers</Kicker>
          <h2 id="trust-title">Ditch the bidding wars. Work smarter.</h2>
          <Stagger className="lv-points">
            <Item from="left">
              <span className="lv-tile">
                <Icon name="payment" size={22} />
              </span>
              <div>
                <h3>Payment Clarity</h3>
                <p>
                  Agree payment terms in rupees and milestones with the client before a project
                  starts.
                </p>
              </div>
            </Item>
            <Item from="left">
              <span className="lv-tile">
                <Icon name="shield" size={22} />
              </span>
              <div>
                <h3>Showcase Your Skills</h3>
                <p>
                  Build a profile that helps potential clients understand your experience and work.
                </p>
              </div>
            </Item>
          </Stagger>
        </div>
        <Reveal from="right">
          <div className="lv-profile">
            <span className="lv-sticker">Example profile</span>
            <div className="lv-mock-head">
              <span className="lv-avatar">S</span>
              <div>
                <strong>Student name</strong>
                <small>Show what you can do</small>
              </div>
            </div>
            <p>Keep your experience and project work together in one place.</p>
            <Stagger as="ul" className="lv-skills" gap={0.12}>
              {['Skill one', 'Skill two', 'Skill three', 'Skill four'].map((s) => (
                <Item as="li" from="pop" key={s}>
                  {s}
                </Item>
              ))}
            </Stagger>
            {['Project one', 'Project two'].map((p) => (
              <div className="lv-project" key={p}>
                <Icon name="code" size={18} />
                <span>{p}</span>
                <small>Example</small>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section id="how-it-works" className="lv-section" aria-labelledby="process-title">
      <div className="lv-wrap lv-editorial">
        <div>
          <h2 id="process-title">How it works</h2>
          <Reveal as="p" className="lv-lead">
            Beginners are supported with AI and 1:1 mentorship from day one.
          </Reveal>
        </div>
        <ol className="lv-steps">
          {data.steps.map(([title, text, icon], i) => (
            <Reveal as="li" key={title}>
              <span className="lv-numeral" aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <span className="lv-tile">
                  <Icon name={icon} size={24} />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Communities() {
  return (
    <section
      id="community"
      className="lv-section lv-band lv-tinted"
      aria-labelledby="communities-title"
    >
      <div className="lv-wrap lv-head">
        <Kicker>National network reach</Kicker>
        <h2 id="communities-title">Backed by communities & student networks</h2>
        <Reveal as="p" className="lv-lead">
          Technology ecosystems, professional networks and university incubation campuses under one
          innovation roof.
        </Reveal>
      </div>
      <Stagger as="ul" className="lv-wrap lv-community">
        {data.communities.map(([icon, title, text]) => (
          <Item as="li" key={title}>
            <span className="lv-tile">
              <Icon name={icon} size={22} />
            </span>
            <h3>{title}</h3>
            <p>{text}</p>
          </Item>
        ))}
      </Stagger>
    </section>
  );
}

export function Language() {
  return (
    <section className="lv-section" aria-labelledby="language-title">
      <div className="lv-wrap lv-split">
        <div>
          <Kicker>Truly inclusive India</Kicker>
          <h2 id="language-title">Work in your language.</h2>
          <Reveal as="p" className="lv-lead">
            OSF aims to make collaboration more accessible across languages, including Hindi and
            other regional languages.
          </Reveal>
          <dl className="lv-defs">
            <div>
              <dt>Regional languages</dt>
              <dd>Explore ways to collaborate in your preferred language.</dd>
            </div>
            <div>
              <dt>Local context</dt>
              <dd>Designed with India’s diverse communities in mind.</dd>
            </div>
          </dl>
        </div>
        <Reveal className="lv-chat">
          <div className="lv-bubble">
            <small>Hindi example</small>
            <p lang="hi">“मैंने प्रोजेक्ट का डिजाइन पूरा कर लिया है, आप एक बार चेक कर लीजिये।”</p>
          </div>
          <span className="lv-chat-arrow" aria-hidden="true">
            →
          </span>
          <div className="lv-bubble lv-bubble-reply">
            <small>English example</small>
            <p>
              “The project designs are finalized. Kindly review the updates at your convenience.”
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Business({ route }) {
  return (
    <section id="business" className="lv-section lv-band lv-navy" aria-labelledby="business-title">
      <div className="lv-wrap lv-split lv-split-top">
        <div>
          <Kicker>For businesses</Kicker>
          <h2 id="business-title">Built for Indian businesses.</h2>
          <Reveal as="p" className="lv-lead">
            Post challenges, see how students actually work and shortlist from colleges across
            India, with room to hire for global projects.
          </Reveal>
          <div className="lv-actions">
            <SplitButton href="/register" onClick={route('/register')} className="lv-on-dark">
              Register your company
            </SplitButton>
            <TextLink href="/login" onClick={route('/login')}>
              Company login
            </TextLink>
          </div>
        </div>
        <div>
          <Stagger className="lv-points">
            {data.business.map(([icon, title, text]) => (
              <Item from="right" key={title}>
                <span className="lv-tile">
                  <Icon name={icon} size={22} />
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </Item>
            ))}
          </Stagger>
          <TrustRow items={data.companyTrust} />
        </div>
      </div>
    </section>
  );
}

export function IndiaFirst() {
  return (
    <section className="lv-section" aria-labelledby="india-title">
      <div className="lv-wrap">
        <div className="lv-head lv-editorial">
          <Kicker>Global standards</Kicker>
          <h2 id="india-title">The India-first ecosystem</h2>
          <Reveal as="p" className="lv-lead">
            High-trust freelancing for the world, from the heart of Indore.
          </Reveal>
        </div>
        <Stagger className="lv-two">
          {data.india.map(([icon, title, text], i) => (
            <Item key={title}>
              <article className={`lv-card lv-india lv-india-${i + 1}`}>
                <span className="lv-tile">
                  <Icon name={icon} size={24} />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            </Item>
          ))}
        </Stagger>
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="lv-section lv-band lv-navy lv-jaali lv-final" aria-labelledby="final-title">
      <div className="lv-wrap lv-split">
        <div>
          <p className="lv-pill">India’s youth innovation championship 2026</p>
          <h2 id="final-title" className="lv-huge">
            Ready to build the <em>future?</em>
          </h2>
          <Reveal as="p" className="lv-hi lv-tagline" lang="hi">
            {data.TAGLINE}
          </Reveal>
        </div>
        <div className="lv-final-action">
          <Reveal as="p" className="lv-lead">
            Join the OSF community to explore live company challenges, compete in national
            hackathons, and connect with verified startups across India and abroad.
          </Reveal>
          <div className="lv-actions">
            <SplitButton
              href={HACK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="lv-on-dark"
            >
              Register for the OSF Hackathon
            </SplitButton>
          </div>
          <small className="lv-note">Opens osfhackathon.in</small>
        </div>
      </div>
    </section>
  );
}

export function Footer({ route }) {
  return (
    <footer className="lv-footer lv-jaali">
      <div className="lv-wrap lv-footer-grid">
        <div>
          <a className="lv-brand lv-brand-chip" href="/" aria-label="OSF home" onClick={route('/')}>
            <img
              src="/landing/osf-brand.png"
              alt="Our Startup Freelancer"
              width="288"
              height="93"
              loading="lazy"
            />
          </a>
          <p>
            India’s first AI-powered ecosystem for freelancers and businesses. Empowering skills,
            creating opportunities.
          </p>
          <small>Build · Launch · Scale</small>
        </div>
        <div>
          <h2>Platform</h2>
          <a href="#opportunities">For Students</a>
          <a href="#business">For companies</a>
          <a href="#journey">Verify Skills</a>
          <a href="#ecosystem">AI Features</a>
        </div>
        <div>
          <h2>Support</h2>
          <a href="#community">About OSF</a>
          <a href="/contact" onClick={route('/contact')}>
            Talk to Us
          </a>
          <a href="#hackathon">OSF Hackathon</a>
          <a href="/terms" onClick={route('/terms')}>
            Terms & Conditions
          </a>
          <a href="/privacy" onClick={route('/privacy')}>
            Privacy Policy
          </a>
        </div>
        <div>
          <h2>Headquarters</h2>
          <p className="lv-address">
            <Icon name="pin" size={16} />
            <span>
              Navlakha, Indore,
              <br />
              Madhya Pradesh, 452001
              <br />
              India
            </span>
          </p>
          <a href="mailto:contact@ourstartupfreelancer.com">
            <Icon name="mail" size={16} /> contact@ourstartupfreelancer.com
          </a>
          <a href="tel:+919424871885">
            <Icon name="phone" size={16} /> +91 94248 71885
          </a>
        </div>
      </div>
      <div className="lv-wrap lv-footer-bottom">
        <span>© {new Date().getFullYear()} Our Startup Freelancer. Empowering Indian talent.</span>
        <span>Made with ♥ in Indore.</span>
      </div>
    </footer>
  );
}
