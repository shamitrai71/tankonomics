import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig} from 'framer-motion';
import App from './App.tsx';
import {ENTER} from './lib/motion';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig transition={ENTER} reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
);
