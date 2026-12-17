import React from 'react';
import ReactDOM from 'react-dom/client';
import DesignPreview from './DesignPreview';
import './styles.css';
import './design-preview.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><DesignPreview /></React.StrictMode>,
);
