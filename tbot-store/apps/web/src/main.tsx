import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { isServerlessHost, resolveStoredImage } from './lib/api';

// On Telegram Serverless, uploaded product images live in the bot's database and are
// not plain URLs; swap them for blob URLs fetched through the `api` endpoint.
if (isServerlessHost()) {
  const swap = (img: HTMLImageElement) => {
    const src = img.getAttribute('src');
    const pending = src ? resolveStoredImage(src) : null;
    pending?.then((url) => { if (img.getAttribute('src') === src) img.src = url; }).catch(() => undefined);
  };
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'attributes' && mutation.target instanceof HTMLImageElement) swap(mutation.target);
      mutation.addedNodes.forEach((node) => {
        if (node instanceof HTMLImageElement) swap(node);
        else if (node instanceof HTMLElement) node.querySelectorAll('img').forEach(swap);
      });
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
}

const root = document.getElementById('root');
if (!root) throw new Error('Root element not found');
createRoot(root).render(<App />);
