import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import './index.css'
import App from './App.jsx'

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  const key = 'tthc_fe_chunk_reload_at'
  const last = Number(window.sessionStorage.getItem(key) || 0)
  if (!last || Date.now() - last > 15_000) {
    window.sessionStorage.setItem(key, String(Date.now()))
    window.location.reload()
  }
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <ToastContainer position="top-center" autoClose={4000} />
  </StrictMode>,
)
