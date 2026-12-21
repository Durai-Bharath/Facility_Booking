import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthContext } from '../app/auth'
import FeedbackProvider from '../components/ui/FeedbackProvider'

/**
 * Render one page as a signed-in user, with the app's feedback (toast/confirm) and a router.
 * `routes` adds stub pages so navigation away from the page can be checked.
 */
export function renderPage(ui, { user, path = '/', routes = {}, auth: authOverrides = {} } = {}) {
  const auth = { user, login: async () => user, logout: () => {}, notice: '', changePassword: async () => ({}), ...authOverrides }
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext.Provider value={auth}>
        <FeedbackProvider>
          <Routes>
            <Route path={path.split('?')[0]} element={ui} />
            {Object.entries(routes).map(([p, el]) => <Route key={p} path={p} element={el} />)}
          </Routes>
        </FeedbackProvider>
      </AuthContext.Provider>
    </MemoryRouter>,
  )
}
