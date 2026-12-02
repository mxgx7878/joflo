'use client';
import { Printer } from 'lucide-react';
import { useStore } from '@/lib/store';
import { money, fmtDate, INVOICE_STATUS, COD_NOTE, CASH_METHODS, addressLines, isOnDelivery } from '@/lib/format';
import { Pill } from '@/components/ui';

/** Printable invoice (browser print → PDF). Used in the customer account and the admin. */
export default function InvoiceView({ invoice, back }) {
  const settings = useStore((s) => s.settings);
  const store = settings.store || {};
  const inv = settings.invoice || {};
  const b = invoice.billTo || {};
  const a = invoice.shipTo || null;
  // cash / check orders: show what's been received and what's still owed, from the order's recorded payments
  const order = useStore((s) => s.orders.find((o) => o.id === invoice.orderId));
  const cash = order && isOnDelivery(order.paymentMethod) && invoice.status !== 'void' ? order : null;
  // office (billing) address: kept on invoices issued after the office / delivery split, else the order's copy
  const bAddr = b.address || order?.billingAddress || null;
  const received = (cash?.cashPayments || []).filter((pm) => !pm.voided);
  const paid = cash ? cash.paid || 0 : 0;
  const balance = cash ? Math.max(0, Math.round((invoice.total - paid) * 100) / 100) : 0;
  const dueText = invoice.status === 'paid' ? 'Paid'
    : invoice.status === 'partially_paid' ? (cash ? `Balance ${money(balance)}` : 'Balance due by card')
      : invoice.notes && /^check on delivery/i.test(invoice.notes) ? 'On delivery (check)' : 'On delivery (cash / check)';
  return (
    <div className="invoice-page">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-5">
        {back}
        <button type="button" onClick={() => window.print()} className="dash-btn dash-btn-navy"><Printer /> Print / Save PDF</button>
      </div>
      <article className="dash-card p-6 sm:p-10 max-w-[880px] mx-auto bg-white">
        <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-6 border-b border-navy/10">
          <div>
            <img src="/brand/logo.webp" alt="JOLOF TRADE CENTER" className="h-16 w-auto" />
            {/* client's format: street / city, state ZIP / email / phone — each on its own line */}
            <p className="text-[12.5px] text-charcoal/65 mt-3 leading-relaxed">
              {[...addressLines(store.address), store.email, store.phone].filter(Boolean).map((l, i) => <span key={i} className="block">{l}</span>)}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="font-display text-[2rem] text-navy leading-none">Invoice</p>
            <p className="text-[14px] font-extrabold text-navy mt-2">{invoice.id}</p>
            <div className="mt-2 sm:flex sm:justify-end"><Pill meta={INVOICE_STATUS[invoice.status] || INVOICE_STATUS.unpaid} /></div>
            <dl className="mt-3 text-[12.5px] text-charcoal/70 space-y-0.5">
              <div><dt className="inline">Issued: </dt><dd className="inline font-bold text-navy">{fmtDate(invoice.issuedAt)}</dd></div>
              {invoice.dueAt ? <div><dt className="inline">Due: </dt><dd className="inline font-bold text-navy">{fmtDate(invoice.dueAt)}</dd></div> : <div><dt className="inline">Due: </dt><dd className="inline font-bold text-navy">{dueText}</dd></div>}
              <div><dt className="inline">Order: </dt><dd className="inline font-bold text-navy">{invoice.orderId}</dd></div>
            </dl>
          </div>
        </header>

        <section className="grid sm:grid-cols-2 gap-6 py-6 text-[13.5px]">
          <div>
            <p className="dash-label">Bill to</p>
            <p className="font-bold text-navy">{b.company || b.name}</p>
            {b.company && <p className="text-charcoal/70">{b.name}</p>}
            {bAddr && <p className="text-charcoal/70 leading-relaxed">{bAddr.line1}<br />{bAddr.city} {bAddr.state} {bAddr.postcode}</p>}
            {b.email && <p className="text-charcoal/70">{b.email}</p>}
            {b.phone && <p className="text-charcoal/70">{b.phone}</p>}
          </div>
          {a && (
            <div>
              <p className="dash-label">Deliver to</p>
              <p className="text-charcoal/80 leading-relaxed">{a.line1}<br />{a.city} {a.state} {a.postcode}<br />{a.country || 'United States'}</p>
            </div>
          )}
        </section>

        <table className="w-full text-[13.5px]">
          <thead>
            <tr className="border-y border-navy/10 text-left text-[11px] uppercase tracking-[.12em] text-charcoal/55">
              <th className="py-2.5 font-extrabold">Item</th><th className="py-2.5 font-extrabold text-right">Qty</th><th className="py-2.5 font-extrabold text-right">Unit price</th><th className="py-2.5 font-extrabold text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {(invoice.lines || []).map((l, i) => (
              <tr key={i} className="border-b border-navy/5 align-top">
                <td className="py-3 pr-3"><p className="font-bold text-navy">{l.name}</p>{l.size && <p className="text-[12px] text-charcoal/55">{l.size}</p>}</td>
                <td className="py-3 text-right whitespace-nowrap">{l.qty}{l.unit && l.unit !== 'units' ? ` ${l.unit}` : ''}</td>
                <td className="py-3 text-right whitespace-nowrap">{money(l.price)}</td>
                <td className="py-3 text-right whitespace-nowrap font-bold text-navy">{money(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-5 ml-auto max-w-[300px] text-[13.5px] space-y-1.5">
          <div className="flex justify-between"><span className="text-charcoal/60">Subtotal</span><span className="font-bold">{money(invoice.subtotal)}</span></div>
          <div className="flex justify-between"><span className="text-charcoal/60">Delivery</span><span className="font-bold">{invoice.deliveryFee ? money(invoice.deliveryFee) : 'Free'}</span></div>
          {invoice.discount > 0 && <div className="flex justify-between"><span className="text-charcoal/60">Discount</span><span className="font-bold">−{money(invoice.discount)}</span></div>}
          {invoice.cardFee > 0 && <div className="flex justify-between"><span className="text-charcoal/60">Card processing fee</span><span className="font-bold">{money(invoice.cardFee)}</span></div>}
          <div className="flex justify-between pt-2 border-t border-navy/15 text-[17px]"><span className="font-extrabold text-navy">{cash && paid > 0 ? 'Total' : 'Total due'}</span><span className="font-extrabold text-navy">{money(invoice.total)} <span className="text-[11px] text-charcoal/45">USD</span></span></div>
          {cash && paid > 0 && (
            <>
              <div className="flex justify-between"><span className="text-charcoal/60">{balance > 0 ? 'Paid (deposit)' : 'Paid'}</span><span className="font-bold text-emerald">−{money(paid)}</span></div>
              <div className="flex justify-between pt-2 border-t border-navy/15 text-[17px]"><span className="font-extrabold text-navy">Balance due</span><span className={`font-extrabold ${balance > 0 ? 'text-[#8a6417]' : 'text-emerald'}`}>{money(balance)} <span className="text-[11px] text-charcoal/45">USD</span></span></div>
            </>
          )}
        </div>

        {received.length > 0 && (
          <div className="mt-6 text-[12.5px]">
            <p className="dash-label">Payments received</p>
            <table className="w-full">
              <tbody>
                {received.slice().reverse().map((pm) => (
                  <tr key={pm.id} className="border-b border-navy/5">
                    <td className="py-1.5 pr-3">{pm.receivedAt ? fmtDate(pm.receivedAt) : fmtDate(pm.at)}</td>
                    <td className="py-1.5 pr-3">{CASH_METHODS[pm.method] || 'Cash / check'}{pm.checkNumber ? ` #${pm.checkNumber}` : ''}</td>
                    <td className="py-1.5 text-right font-bold text-navy">{money(pm.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <footer className="mt-8 pt-5 border-t border-navy/10 text-[12.5px] text-charcoal/65 space-y-2">
          <p><b className="text-navy">Payment:</b> {invoice.notes || inv.payTo || COD_NOTE} Invoice reference <b className="text-navy">{invoice.id}</b>.</p>
          {inv.footer && <p>{inv.footer}</p>}
        </footer>
      </article>
      <style>{`
        @media print {
          aside, nav, header.no-print, .no-print, [role="status"] { display: none !important; }
          body { background: #fff !important; }
          main { padding: 0 !important; }
          .invoice-page .dash-card { border: none !important; box-shadow: none !important; padding: 0 !important; }
        }
      `}</style>
    </div>
  );
}
