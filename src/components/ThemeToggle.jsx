import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { BackgroundToggle } from './AuroraBackground';

export default function ThemeToggle({ theme, onChange }) {
  const reduced = useReducedMotion();
  return <div className="display-settings"><motion.div className="theme-toggle" whileHover={reduced ? {} : { y: -2, scale: 1.02 }} transition={{ duration: 0.22 }}>
    <span aria-hidden="true">☼</span>
    <Switch id="theme" checked={theme === 'dark'} onCheckedChange={checked => onChange(checked ? 'dark' : 'light')} aria-label="Темная тема" />
    <Label htmlFor="theme">{theme === 'dark' ? 'Темная' : 'Светлая'}</Label>
  </motion.div><BackgroundToggle /></div>;
}
