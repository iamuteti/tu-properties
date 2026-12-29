'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { KeyRound, Shield, Building, Wrench, Calculator, ShoppingCart, FileSignature, HardHat, UserRound, ArrowRight, Copy, Check } from 'lucide-react';

interface DemoAccount {
  role: string;
  badge: string;
  email: string;
  description: string;
  icon: React.ElementType;
  /** A resident login opens the portal, not the back office. */
  kind?: 'staff' | 'portal';
}

const DEMO_PASSWORD = 'Password123!';

/** Every role, in one organization that has data in every module. */
const FULL_DEMO: DemoAccount[] = [
  {
    role: 'Organization Administrator',
    badge: 'Full Access',
    email: 'admin@rohi.co.ke',
    description: 'Complete operational control across every module: properties, billing, leases, users and the general ledger.',
    icon: Shield,
  },
  {
    role: 'Property & Operations Manager',
    badge: 'Operations',
    email: 'manager@rohi.co.ke',
    description: 'Tenant management, lease renewals, unit turnover, meter readings and maintenance oversight.',
    icon: Building,
  },
  {
    role: 'Finance & Ledger Accountant',
    badge: 'Accounting',
    email: 'finance@rohi.co.ke',
    description: 'Double-entry general ledger, FIFO waterfall reconciliation, statutory tax and landlord payout batches.',
    icon: Calculator,
  },
  {
    role: 'Maintenance Lead & Triage',
    badge: 'Facilities',
    email: 'maintenance@rohi.co.ke',
    description: 'Emergency work orders, contractor directory, RFQ multi-quotes and asset preventive maintenance schedules.',
    icon: Wrench,
  },
  {
    role: 'Procurement & Vendors',
    badge: 'Procurement',
    email: 'procurement@rohi.co.ke',
    description: 'Purchase requests, RFQ award, purchase orders, goods receipt and supplier bill entry.',
    icon: ShoppingCart,
  },
  {
    role: 'Leasing & Tenant Relations',
    badge: 'Leasing',
    email: 'leasing@rohi.co.ke',
    description: 'Applicant pipeline, renewal offers, move-in handovers and resident request approvals.',
    icon: FileSignature,
  },
  {
    role: 'Field Technician',
    badge: 'Field',
    email: 'technician@rohi.co.ke',
    description: 'Work order execution, asset history — and the technician’s own payslips and leave requests.',
    icon: HardHat,
  },
  {
    role: 'Resident Portal',
    badge: 'Portal',
    email: 'tenant@rohi.co.ke',
    description: 'The resident’s own view: invoices, receipts, documents and repair requests. Nothing else.',
    icon: UserRound,
    kind: 'portal',
  },
];

/**
 * The second demo: the visitor picks where they operate. Each market is its own
 * organization, rebuilt daily with the rest. The logins are fixed by the seed
 * (`DEMO_SITE_MARKETS` in the backend), so add a market in both places.
 */
const MARKETS = [
  { code: 'us', label: 'United States', currency: 'USD', organization: 'Harborline Property Group' },
  { code: 'gb', label: 'United Kingdom', currency: 'GBP', organization: 'Alderway Lettings' },
  { code: 'za', label: 'South Africa', currency: 'ZAR', organization: 'Protea Ridge Property Management' },
  { code: 'ae', label: 'United Arab Emirates', currency: 'AED', organization: 'Sandbar Property Management' },
  { code: 'in', label: 'India', currency: 'INR', organization: 'Gulmohar Estate Services' },
];

const marketAccounts = (code: string): DemoAccount[] => [
  {
    role: 'Organization Administrator',
    badge: 'Full Access',
    email: `admin@${code}.example.com`,
    description: 'Buildings, units, residents, leases, invoices, payments and the accounts, in your currency.',
    icon: Shield,
  },
  {
    role: 'Resident Portal',
    badge: 'Portal',
    email: `tenant@${code}.example.com`,
    description: 'What your tenants see: their lease, invoices, receipts and repair requests.',
    icon: UserRound,
    kind: 'portal',
  },
];

function AccountCard({ account, organization }: { account: DemoAccount; organization: string }) {
  const [copied, setCopied] = useState(false);
  const Icon = account.icon;
  const isPortal = account.kind === 'portal';

  const handleCopy = () => {
    navigator.clipboard.writeText(account.email);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
      <div className={`group relative flex flex-col justify-between p-6 rounded-2xl border transition-all duration-200 shadow-sm hover:shadow-sm  ${isPortal ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200/90 dark:border-emerald-900/60 hover:border-emerald-400/50' : 'bg-surface-raised border-line/90 dark:border-line hover:border-brand-500/40'}`}>
        <div>
          {/* Card Header */}
          <div className="flex items-center justify-between mb-4">
            <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${isPortal ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400' : 'bg-brand-500/10 border-brand-500/25 text-brand-700 dark:text-brand-300'}`}>
              <Icon className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-semibold tracking-wider uppercase px-2 py-0.5 rounded-full bg-canvas text-ink-muted border border-line dark:border-line-strong">{account.badge}</span>
          </div>

          <h4 className="text-base font-bold text-ink group-hover:text-brand-700 dark:group-hover:text-brand-300 transition-colors">{account.role}</h4>
          <div className="text-[11px] font-medium text-brand-700 dark:text-brand-300 mt-0.5 mb-2">{organization}</div>
          <p className="text-xs text-ink-subtle leading-relaxed mb-4">{account.description}</p>
        </div>

        {/* Credentials & Quick Action */}
        <div className="space-y-3 pt-3 border-t border-line font-mono text-xs">
          <div className="bg-canvas p-2.5 rounded-lg border border-line space-y-1.5">
            <div className="flex items-center justify-between text-ink-subtle text-[11px]">
              <span>Email:</span>
              <button onClick={handleCopy} className="text-ink-muted hover:text-brand-700 dark:hover:text-brand-300 flex items-center gap-1 cursor-pointer font-sans text-[10px]" title="Copy email">
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-500" />
                    <span className="text-emerald-500">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <div className="text-ink font-semibold truncate select-all">{account.email}</div>

            <div className="flex items-center justify-between text-ink-subtle text-[11px] pt-1 border-t border-line">
              <span>Password:</span>
              <span className="text-ink-muted font-sans text-[11px] font-semibold">{DEMO_PASSWORD}</span>
            </div>
          </div>

          {/* Direct Login Link */}
          <Link href={`/auth/login?email=${encodeURIComponent(account.email)}`} className={`w-full py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer ${isPortal ? 'bg-emerald-700 hover:bg-emerald-600 text-white' : 'bg-brand-500 hover:bg-brand-400 text-white'}`}>
            <span>Log in as this role</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

  );
}

export const DemoAccountsSection: React.FC = () => {
  const [code, setCode] = useState(MARKETS[0].code);
  const market = MARKETS.find((m) => m.code === code) ?? MARKETS[0];

  return (
    <section id="demo-accounts" className="py-24 bg-canvas relative border-b border-line">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-500/10 border border-brand-500/25 text-brand-700 dark:text-brand-300 text-xs font-bold uppercase tracking-wider mb-3">
            <KeyRound className="w-3.5 h-3.5" />
            <span>Instant demo access</span>
          </div>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-ink font-display tracking-tight">Try the live system before you sign up.</h2>
          <p className="mt-4 text-base sm:text-lg text-ink-muted">No registration needed. Demo data is reset every day, so change whatever you like.</p>
        </div>

        <div className="mt-14 pb-6 border-b border-line max-w-2xl">
          <h3 className="text-xl sm:text-2xl font-bold text-ink font-display">Explore everything</h3>
          <p className="mt-2 text-sm text-ink-muted leading-relaxed">A full portfolio with buildings, residents and months of rent, plus maintenance, procurement, payroll, utilities and approvals. Sign in as any role.</p>
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
          {FULL_DEMO.map((account) => (
            <AccountCard key={account.email} account={account} organization="Rohi Estate Management" />
          ))}
        </div>

        <div className="mt-20 flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-line">
          <div className="max-w-2xl">
            <h3 className="text-xl sm:text-2xl font-bold text-ink font-display">See it in your market</h3>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">A property portfolio with local places, your currency, leases, rent collection and accounts.</p>
          </div>
          <label className="flex flex-col gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-subtle shrink-0">
            Your market
            <select value={code} onChange={(event) => setCode(event.target.value)} className="rounded-lg border border-line bg-surface-raised px-3 py-2.5 text-sm font-semibold normal-case tracking-normal text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
              {MARKETS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label} ({option.currency})
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
          {marketAccounts(market.code).map((account) => (
            <AccountCard key={account.email} account={account} organization={market.organization} />
          ))}
        </div>

        <p className="mt-8 text-center text-xs text-ink-subtle">
          Every login above uses the password <span className="font-mono font-semibold text-ink-muted">{DEMO_PASSWORD}</span>.
        </p>
      </div>
    </section>
  );
};
