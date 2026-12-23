import { Link } from 'react-router-dom'
import { usePageTitle } from '../../app/usePageTitle'

/**
 * Page title (the page's only <h1>), optional description and actions. The title defaults to the
 * current route's title, so the heading, the menu entry and the browser tab always agree.
 * back: optional { to, label } link to the page this one was opened from.
 */
export default function PageHeader({ title, description, actions, back }) {
  const pageTitle = usePageTitle()
  const heading = title ?? pageTitle
  return (
    <div className="mb-6">
      {back && <BackLink {...back} />}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{heading}</h1>
          {description && <p className="mt-1 max-w-3xl text-sm text-slate-600">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  )
}

function BackLink({ to, label }) {
  return (
    <p className="mb-2 text-sm">
      <Link to={to} className="font-medium"><span aria-hidden="true">←</span> {label}</Link>
    </p>
  )
}
