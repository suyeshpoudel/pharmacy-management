import { Link, Navigate } from 'react-router-dom';
import { Boxes, Building2, CalendarClock, Check, ClipboardList, FileText, History, Layers3, PackageCheck, Pill, ReceiptText, ShieldCheck, ShoppingCart, Users } from 'lucide-react';
import { Logo } from '../../components/layout/Logo';
import { PageLoader } from '../../components/ui/States';
import { useAuth } from '../auth/useAuth';

const features = [
  { icon: Boxes, title: 'Know what’s on your shelves', description: 'Track stock by branch and batch, with expiry dates and movement history in one place.' },
  { icon: ShoppingCart, title: 'Keep the counter moving', description: 'Build a sale, check available stock, and create an invoice in a straightforward workflow.' },
  { icon: ShieldCheck, title: 'Give your team the right access', description: 'Organize work across branches with roles for administrators and staff.' },
];

export function LandingPage() {
  const { status } = useAuth();
  if (status === 'loading') return <PageLoader />;
  if (status === 'authenticated') return <Navigate to="/overview" replace />;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-8 lg:px-10">
          <Link to="/" aria-label="PharmacyOS home"><Logo /></Link>
          <nav aria-label="Landing page" className="flex items-center gap-5 sm:gap-8">
            <a href="#features" className="hidden text-sm font-medium text-slate-600 hover:text-emerald-700 sm:block">Features</a>
            <a href="#how-it-works" className="hidden text-sm font-medium text-slate-600 hover:text-emerald-700 md:block">How it works</a>
            <a href="#team" className="hidden text-sm font-medium text-slate-600 hover:text-emerald-700 md:block">For your team</a>
            <Link to="/login" className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800">Sign in</Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="overflow-hidden bg-gradient-to-b from-emerald-50/80 via-white to-white">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-16 pt-16 sm:px-8 sm:pb-24 sm:pt-24 lg:grid-cols-[1fr_1fr] lg:gap-16 lg:px-10 lg:pt-28">
            <div className="max-w-xl">
              <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-800"><span className="h-2 w-2 rounded-full bg-emerald-600" /> Pharmacy management, made clearer</p>
              <h1 className="text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl lg:text-6xl lg:leading-[1.08]">More clarity for every day at your pharmacy.</h1>
              <p className="mt-6 max-w-lg text-base leading-7 text-slate-600 sm:text-lg">Bring your medicines, inventory, and sales together in one workspace designed for your pharmacy team.</p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link to="/login" className="rounded-lg bg-emerald-700 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800">Open your workspace</Link>
                <a href="#features" className="rounded-lg px-2 py-3 text-sm font-semibold text-slate-700 hover:text-emerald-700">Explore features</a>
              </div>
              <p className="mt-6 text-sm text-slate-500">Built for pharmacy teams and multiple branches.</p>
            </div>

            <div className="relative mx-auto w-full max-w-xl" aria-label="Illustration of the PharmacyOS workspace">
              <div className="absolute -inset-8 rounded-full bg-emerald-100/70 blur-3xl" aria-hidden="true" />
              <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_70px_-20px_rgba(15,65,50,0.25)]">
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                  <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white"><Pill className="h-4 w-4" /></span><span className="text-sm font-semibold">PharmacyOS</span></div>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">Your workspace</span>
                </div>
                <div className="grid grid-cols-[56px_1fr] sm:grid-cols-[130px_1fr]">
                  <div className="space-y-4 border-r border-slate-100 bg-slate-50/70 px-4 py-6 text-slate-400">
                    <div className="flex items-center gap-2 text-emerald-700"><Layers3 className="h-4 w-4 shrink-0" /><span className="hidden text-xs font-semibold sm:block">Overview</span></div>
                    <div className="flex items-center gap-2"><Pill className="h-4 w-4 shrink-0" /><span className="hidden text-xs sm:block">Medicines</span></div>
                    <div className="flex items-center gap-2"><Boxes className="h-4 w-4 shrink-0" /><span className="hidden text-xs sm:block">Inventory</span></div>
                    <div className="flex items-center gap-2"><ReceiptText className="h-4 w-4 shrink-0" /><span className="hidden text-xs sm:block">Sales</span></div>
                  </div>
                  <div className="space-y-4 p-5 sm:p-6">
                    <div><p className="text-xs font-medium text-emerald-700">A clearer view</p><p className="mt-1 text-lg font-semibold text-slate-900">Your pharmacy, organized.</p></div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-slate-200 p-3"><Boxes className="h-5 w-5 text-emerald-600" /><p className="mt-3 text-sm font-semibold">Stock</p><p className="mt-1 text-xs text-slate-500">By batch & branch</p></div>
                      <div className="rounded-xl border border-slate-200 p-3"><ReceiptText className="h-5 w-5 text-emerald-600" /><p className="mt-3 text-sm font-semibold">Sales</p><p className="mt-1 text-xs text-slate-500">Ready to review</p></div>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-4"><div className="flex items-center gap-2 text-emerald-800"><ClipboardList className="h-4 w-4" /><span className="text-sm font-semibold">A better daily rhythm</span></div><p className="mt-1 text-xs leading-5 text-emerald-800/80">From receiving stock to recording a sale.</p></div>
                  </div>
                </div>
              </div>
              <p className="relative mt-3 text-right text-xs text-slate-500">Illustrative workspace preview</p>
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-6 border-t border-slate-100 bg-slate-50/80 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
            <div className="max-w-2xl"><p className="text-sm font-semibold text-emerald-700">Made for the everyday</p><h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">The essentials, in one place.</h2><p className="mt-4 text-base leading-7 text-slate-600">Spend less time piecing information together and more time looking after your customers.</p></div>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {features.map(({ icon: Icon, title, description }) => <article key={title} className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Icon className="h-5 w-5" /></div><h3 className="mt-6 text-lg font-semibold text-slate-900">{title}</h3><p className="mt-3 text-sm leading-6 text-slate-600">{description}</p></article>)}
            </div>
          </div>
        </section>
        <section id="how-it-works" className="scroll-mt-6 bg-white py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
            <div className="grid gap-7 lg:grid-cols-[1fr_1fr] lg:items-end lg:gap-20">
              <div>
                <p className="text-sm font-semibold text-emerald-700">From shelf to sale</p>
                <h2 className="mt-3 max-w-xl text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">A simpler flow for a busy day.</h2>
              </div>
              <p className="max-w-xl text-base leading-7 text-slate-600">Keep the information your team needs close at hand, whether you’re receiving a delivery, checking a batch, or serving a customer.</p>
            </div>
            <div className="mt-12 grid gap-0 border-t border-slate-200 md:grid-cols-3">
              {[
                { icon: Pill, title: 'Build your catalog', text: 'Keep medicine names, categories, prices, and manufacturer details together in a shared catalog.' },
                { icon: PackageCheck, title: 'Record your stock', text: 'Add batches to a branch with quantities and expiry dates, and record adjustments as stock changes.' },
                { icon: ReceiptText, title: 'Complete the sale', text: 'Find available medicines, build a cart, and create an invoice as stock is deducted.' },
              ].map(({ icon: Icon, title, text }) => (
                <article key={title} className="border-b border-slate-200 py-8 md:border-b-0 md:border-r md:px-8 md:first:pl-0 md:last:border-r-0 md:last:pr-0">
                  <Icon className="h-6 w-6 text-emerald-700" aria-hidden="true" />
                  <h3 className="mt-5 text-lg font-semibold text-slate-900">{title}</h3>
                  <p className="mt-3 text-base leading-7 text-slate-600">{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="overflow-hidden bg-emerald-950 py-20 text-white sm:py-28">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-2 lg:gap-20 lg:px-10">
            <div>
              <p className="text-sm font-semibold text-emerald-300">Inventory with context</p>
              <h2 className="mt-3 max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">See more than a stock count.</h2>
              <p className="mt-5 max-w-lg text-base leading-7 text-emerald-50/80">Know where a medicine is held, when its batches expire, and how quantities have changed. Find the details you need to make informed decisions.</p>
              <ul className="mt-8 space-y-4 text-sm text-emerald-50 sm:text-base">
                <li className="flex items-start gap-3"><CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" /> Track batch expiry dates and low stock.</li>
                <li className="flex items-start gap-3"><Building2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" /> View stock in the context of each branch.</li>
                <li className="flex items-start gap-3"><History className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" /> Review stock movement history.</li>
              </ul>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white p-5 text-slate-900 shadow-2xl sm:p-7">
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-5"><div><p className="text-sm font-semibold text-slate-900">Batch inventory</p><p className="mt-1 text-sm text-slate-500">A closer look at your stock</p></div><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">By branch</span></div>
              <div className="space-y-1 py-3">
                <div className="flex items-center gap-3 rounded-lg px-2 py-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"><Boxes className="h-5 w-5" /></div><div className="min-w-0 flex-1"><p className="text-sm font-semibold">Medicine batches</p><p className="mt-0.5 text-sm text-slate-500">Quantities and expiry dates</p></div><Check className="h-5 w-5 shrink-0 text-emerald-600" /></div>
                <div className="flex items-center gap-3 rounded-lg px-2 py-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700"><CalendarClock className="h-5 w-5" /></div><div className="min-w-0 flex-1"><p className="text-sm font-semibold">Expiry visibility</p><p className="mt-0.5 text-sm text-slate-500">Find batches approaching expiry</p></div><Check className="h-5 w-5 shrink-0 text-emerald-600" /></div>
                <div className="flex items-center gap-3 rounded-lg px-2 py-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><History className="h-5 w-5" /></div><div className="min-w-0 flex-1"><p className="text-sm font-semibold">Movement history</p><p className="mt-0.5 text-sm text-slate-500">A record of stock changes</p></div><Check className="h-5 w-5 shrink-0 text-emerald-600" /></div>
              </div>
              <p className="border-t border-slate-100 pt-4 text-xs text-slate-500">Illustrative feature preview</p>
            </div>
          </div>
        </section>

        <section id="team" className="scroll-mt-6 bg-slate-50 py-20 sm:py-28">
          <div className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20 lg:px-10">
            <div><p className="text-sm font-semibold text-emerald-700">One workspace, your team</p><h2 className="mt-3 max-w-lg text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">The right information for the right people.</h2><p className="mt-5 max-w-lg text-base leading-7 text-slate-600">From a single counter to multiple branches, PharmacyOS helps your team work with a consistent view of the business.</p></div>
            <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-6 sm:px-8">
              <div className="flex gap-4 py-6"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Building2 className="h-5 w-5" /></div><div><h3 className="font-semibold text-slate-900">Multi-branch visibility</h3><p className="mt-1 text-sm leading-6 text-slate-600">Organize inventory and sales by branch, with access shaped by each user’s assignments.</p></div></div>
              <div className="flex gap-4 py-6"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Users className="h-5 w-5" /></div><div><h3 className="font-semibold text-slate-900">Roles for your team</h3><p className="mt-1 text-sm leading-6 text-slate-600">Super administrators, branch administrators, and staff each have a role in the workspace.</p></div></div>
              <div className="flex gap-4 py-6"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><FileText className="h-5 w-5" /></div><div><h3 className="font-semibold text-slate-900">Records you can revisit</h3><p className="mt-1 text-sm leading-6 text-slate-600">Look up invoices and stock movements when you need to review a transaction.</p></div></div>
            </div>
          </div>
        </section>

        <section className="bg-white py-20 sm:py-24">
          <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-[0.75fr_1.25fr] lg:gap-20 lg:px-10">
            <div><p className="text-sm font-semibold text-emerald-700">Getting started</p><h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">Good to know.</h2></div>
            <div className="divide-y divide-slate-200 border-y border-slate-200">
              <details className="group py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-slate-900">Who can use PharmacyOS?<span className="text-xl font-normal text-emerald-700 group-open:rotate-45" aria-hidden="true">+</span></summary><p className="mt-3 max-w-2xl text-base leading-7 text-slate-600">PharmacyOS is for pharmacy teams. Sign in using the account provided by your administrator; the features you see depend on your role and branch access.</p></details>
              <details className="group py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-slate-900">Can I manage more than one branch?<span className="text-xl font-normal text-emerald-700 group-open:rotate-45" aria-hidden="true">+</span></summary><p className="mt-3 max-w-2xl text-base leading-7 text-slate-600">Yes. Stock and sales are associated with branches, and administrators can manage access according to a team member’s role.</p></details>
              <details className="group py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-slate-900">What happens when a sale is recorded?<span className="text-xl font-normal text-emerald-700 group-open:rotate-45" aria-hidden="true">+</span></summary><p className="mt-3 max-w-2xl text-base leading-7 text-slate-600">The sale creates an invoice and deducts stock from available batches. You can return to the invoice later to review or print it.</p></details>
            </div>
          </div>
        </section>
        <section className="bg-emerald-950 px-5 py-16 text-white sm:px-8 sm:py-20"><div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 lg:flex-row lg:items-center lg:px-2"><div><h2 className="text-3xl font-semibold tracking-tight">Ready to get to work?</h2><p className="mt-3 max-w-xl text-base leading-7 text-emerald-100/80">Sign in with your pharmacy account to access your workspace.</p></div><Link to="/login" className="shrink-0 rounded-lg bg-white px-6 py-3 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-50">Sign in to PharmacyOS</Link></div></section>
      </main>
      <footer className="border-t border-slate-100 bg-white px-5 py-6 sm:px-8"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-sm text-slate-500 lg:px-2"><span className="font-semibold text-slate-700">PharmacyOS</span><span>Pharmacy management for your team.</span></div></footer>
    </div>
  );
}
