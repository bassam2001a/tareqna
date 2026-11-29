import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './src/App.jsx'
import SharePage from './src/screens/SharePage.jsx'
import './index.css'

const shareToken = new URLSearchParams(window.location.search).get('t');
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {shareToken ? <SharePage token={shareToken} /> : <App />}
  </React.StrictMode>,
)

// تثبيت التطبيق (PWA): نسجل الـservice worker في النسخة المنشورة بس
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
