import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import ThemeToggle from './ThemeToggle';

export default function WelcomeScreen({ theme, onThemeChange, children, storageError }) {
  const reduced = useReducedMotion();
  const hover = (type = 'text', rotate = 0) => reduced ? {} : {
    whileHover: type === 'figure' ? { y: -8, scale: 1.03, rotate } : type === 'button' ? { y: -3, scale: 1.02 } : { scale: 1.01 },
    ...(type === 'button' ? { whileFocus: { y: -3, scale: 1.02 } } : {}),
    transition: { duration: type === 'button' ? 0.36 : 0.4, ease: [0.22, 1, 0.36, 1] },
  };
  const entrance = (delay) => ({ initial: reduced ? false : { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: reduced ? 0 : 0.6, delay: reduced ? 0 : delay, ease: [0.22, 1, 0.36, 1] } });
  return <div className="welcome">
    <div className="welcome-bar glass">
      <motion.a {...hover('button')} className="brand welcome-brand" href="#welcome">Professional <strong>Collector<span>.</span></strong></motion.a>
      <div className="welcome-nav"><motion.a {...hover('button')} href="#how-it-works">Как это работает</motion.a><ThemeToggle theme={theme} onChange={onThemeChange} /></div>
    </div>
    <main id="welcome" className="welcome-main">
      {storageError && <div className="warning" role="alert">{storageError}</div>}
      <div className="hero auth-hero">
        <div>
        <motion.p {...hover()} className="welcome-eyebrow"><span /> Личная коллекция профессионального опыта</motion.p>
        <motion.h1 {...entrance(0.08)}>Ваш опыт.<br /><span>В нужной подборке.</span></motion.h1>
        <motion.p {...entrance(0.16)} className="hero-description">Сохраняйте проекты и собирайте из них историю<br className="desktop-break" /> под конкретную вакансию.</motion.p>
        </div>
        {children}
      </div>
      <section id="how-it-works" className="journey" aria-label="Как работает Professional Collector">
        <div className="journey-line" aria-hidden="true" />
        <div className="journey-step">
          <motion.div {...hover('figure', -2)} className="figure-space" aria-hidden="true"><div className="case-stack"><div className="stack-back glass" /><div className="stack-middle glass" /><div className="stack-front glass"><span className="mini-label">МОЙ ПРОЕКТ</span><div className="mini-title">От задачи<br />к результату</div><div className="mini-tags"><span>React</span><span>Дизайн</span></div><div className="mini-line" /></div></div></motion.div>
          <motion.div {...hover()} className="step-copy"><span className="step-number">01 / БИБЛИОТЕКА</span><h2>Сохраните</h2><p>Проекты, вашу роль<br />и то, чего удалось достичь.</p></motion.div>
        </div>
        <div className="journey-step">
          <motion.div {...hover('figure', 2)} className="figure-space" aria-hidden="true"><div className="tag-orbit"><div className="orbit-ring" /><div className="orbit-core glass">↗</div><span className="orbit-tag tag-one glass">Исследования</span><span className="orbit-tag tag-two glass">React</span><span className="orbit-tag tag-three glass">Аналитика</span></div></motion.div>
          <motion.div {...hover()} className="step-copy"><span className="step-number">02 / РЕЛЕВАНТНОСТЬ</span><h2>Выберите</h2><p>Опыт, который отвечает<br />требованиям вакансии.</p></motion.div>
        </div>
        <div className="journey-step">
          <motion.div {...hover('figure', -2)} className="figure-space" aria-hidden="true"><div className="resume-sheet glass"><div className="sheet-top"><span>Моя подборка</span><span>↗</span></div><div className="sheet-heading" /><div className="sheet-line" /><div className="sheet-line short" /><div className="sheet-divider" /><div className="sheet-heading small" /><div className="sheet-line" /><div className="sheet-line short" /><div className="sheet-stamp">Ваш опыт имеет значение</div></div></motion.div>
          <motion.div {...hover()} className="step-copy"><span className="step-number">03 / ВАША ИСТОРИЯ</span><h2>Представьте</h2><p>Соберите сильные кейсы<br />в одну понятную историю.</p></motion.div>
        </div>
      </section>
      <footer className="welcome-footer"><span>Маленькие проекты. Большая история.</span></footer>
    </main>
  </div>;
}
