import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import './index.css'
import App from './App.jsx'

window.addEventListener('vite:preloadError', (event) => {
  const msg = String(event?.payload?.message || event?.payload || '')
  // Không tải lại cả trang (làm mất dữ liệu form) nếu lỗi đến từ PDF worker hoặc MIME
  if (/pdf\.worker|\.mjs|mime\s*type/i.test(msg)) {
    return
  }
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
