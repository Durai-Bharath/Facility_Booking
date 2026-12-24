import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AuthProvider from './app/AuthProvider'
import { useAuth } from './app/auth'
import { DEVELOPED_BY_PATH, FORGOT_PASSWORD_PATH, HOME_PATH, LOGIN_PATH, RESET_PASSWORD_PATH, ROUTES, canOpen } from './app/routes'
import FeedbackProvider from './components/ui/FeedbackProvider'
import LoadingSpinner from './components/ui/LoadingSpinner'
import FacilityTypesProvider from './app/FacilityTypesProvider'
import AppLayout from './components/layout/AppLayout'
import LoginPage from './features/auth/LoginPage'
import ForgotPasswordPage from './features/auth/ForgotPasswordPage'
import ResetPasswordPage from './features/auth/ResetPasswordPage'

const DevelopedByPage = lazy(() => import('./features/team/DevelopedByPage'))

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <FeedbackProvider>
          <AppRoutes />
        </FeedbackProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

function AppRoutes() {
  const { user } = useAuth()
  return (
    <Routes>
      <Route path={LOGIN_PATH} element={<SignedOutOnly><LoginPage /></SignedOutOnly>} />
      <Route path={FORGOT_PASSWORD_PATH} element={<SignedOutOnly><ForgotPasswordPage /></SignedOutOnly>} />
      <Route path={RESET_PASSWORD_PATH} element={<ResetPasswordPage />} />
      <Route path={DEVELOPED_BY_PATH} element={<Suspense fallback={<LoadingSpinner message="Loading page..." />}><DevelopedByPage /></Suspense>} />
      <Route element={<RequireSignIn><FacilityTypesProvider><AppLayout /></FacilityTypesProvider></RequireSignIn>}>
        {ROUTES.map(route => (
          <Route
            key={route.path}
            path={route.path}
            element={<RequireRole route={route}><route.Component /></RequireRole>}
          />
        ))}
      </Route>
      <Route path="*" element={<Navigate to={user ? HOME_PATH : LOGIN_PATH} replace />} />
    </Routes>
  )
}

/**
 * The login page. Once signed in, go back to the page that asked for sign-in (kept in the
 * location state by RequireSignIn), or home. RequireRole still applies on that page.
 */
function SignedOutOnly({ children }) {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) return children
  const from = location.state?.from
  return <Navigate to={from ? `${from.pathname}${from.search || ''}` : HOME_PATH} replace />
}

/** Signed-out visitors go to the login page, which brings them back here afterwards. */
function RequireSignIn({ children }) {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) return <Navigate to={LOGIN_PATH} replace state={{ from: location }} />
  return children
}

/** A page the role may not open sends it home. The server enforces the same rule. */
function RequireRole({ route, children }) {
  const { user } = useAuth()
  if (!canOpen(route, user.role)) return <Navigate to={HOME_PATH} replace />
  return children
}
