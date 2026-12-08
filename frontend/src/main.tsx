import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { warmUpApi } from '@/lib/api/client'
import { msalInstance, signInFromPortal } from '@/lib/auth/msal'

async function bootstrap() {
  warmUpApi()
  await msalInstance.initialize()
  const result = await msalInstance.handleRedirectPromise().catch(() => null)
  if (result?.account) msalInstance.setActiveAccount(result.account)
  if (await signInFromPortal().catch(() => false)) return

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void bootstrap()
