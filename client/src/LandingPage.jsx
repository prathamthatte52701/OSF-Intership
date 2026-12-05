import React from 'react';
import { LazyMotion, MotionConfig } from 'framer-motion';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/noto-sans-devanagari/devanagari-500.css';
import './ui/buttons.css';
import './landing.css';
import Nav from './landing/Nav.jsx';
import { useSmoothScroll } from './landing/environment.jsx';
import {
  Business,
  Communities,
  Ecosystem,
  EventStrip,
  FinalCta,
  Footer,
  Hackathon,
  Hero,
  HowItWorks,
  IndiaFirst,
  Journey,
  Language,
  Opportunities,
  Portal,
  Trust,
  Why,
  Workshop,
} from './landing/sections.jsx';

// domMax (needed for the sliding nav underline) loads as its own chunk.
const features = () => import('./landing/features.js').then((mod) => mod.default);

export default function LandingPage({ go }) {
  const onAnchorClick = useSmoothScroll();
  const route = (path) => (event) => {
    event.preventDefault();
    go(path);
  };

  return (
    <LazyMotion features={features} strict>
      <MotionConfig reducedMotion="user">
        <div className="landing-page" onClick={onAnchorClick}>
          <Nav go={go} route={route} />
          <main>
            <Hero />
            <Journey />
            <Ecosystem />
            <Workshop route={route} />
            <Hackathon />
            <EventStrip />
            <Opportunities />
            <Portal route={route} />
            <Why />
            <Trust />
            <HowItWorks />
            <Communities />
            <Language />
            <Business route={route} />
            <IndiaFirst />
            <FinalCta />
          </main>
          <Footer route={route} />
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
