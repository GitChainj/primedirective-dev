import React from 'react'
import ReactDOM from 'react-dom/client'
import { Analytics } from '@vercel/analytics/react'
import App from './App.jsx'
import { redactAnalyticsEvent } from './lib/analyticsRedact.js'

// No analytics on the gift page: its URL fragment carries the sender's name and
// message, and the page promises that nothing is tracked or stored.
const untracked = window.location.pathname.replace(/\/+$/, '') === '/gift'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
    {!untracked && <Analytics beforeSend={redactAnalyticsEvent} />}
  </React.StrictMode>,
)
