import React from 'react'
import ReactDOM from 'react-dom/client'
import { Analytics } from '@vercel/analytics/react'
import App from './App.jsx'
import { redactAnalyticsEvent } from './lib/analyticsRedact.js'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
    <Analytics beforeSend={redactAnalyticsEvent} />
  </React.StrictMode>,
)
