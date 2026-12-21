import { Link } from '../../router'
import { useDocumentTitle } from '../../hooks'
import { Icon } from '../../ui/icons'

export function NotFoundPage() {
  useDocumentTitle('Page not found')

  return (
    <section className="notfound" aria-labelledby="notfound-title">
      <div className="container notfound-inner">
        <p className="notfound-code" aria-hidden="true">
          404
        </p>
        <p className="eyebrow">Page not found</p>
        <h1 id="notfound-title">This page took a wrong turn</h1>
        <p className="section-lead notfound-lead">
          The address may be mistyped, or the page may have moved. Try one of these instead:
        </p>
        <div className="notfound-actions">
          <Link to="/" className="btn btn-primary">
            <Icon name="arrowLeft" size={16} />
            Back to home
          </Link>
          <Link to="/features" className="btn btn-secondary">
            Features
          </Link>
          <Link to="/pricing" className="btn btn-secondary">
            Pricing
          </Link>
          <Link to="/login" className="btn btn-ghost">
            Log in
          </Link>
        </div>
      </div>
    </section>
  )
}
