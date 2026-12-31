import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { forgetStoredGoogleUser } from './auth/googleSignIn'
import './styles/app.css'

forgetStoredGoogleUser()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
