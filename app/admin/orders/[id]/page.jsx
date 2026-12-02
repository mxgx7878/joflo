'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, Printer, Truck, MapPin, User, FileText, CheckCircle2, Circle, Pencil, Building2 } from 'lucide-react';
import { useStore, useStoreReady } from '@/lib/store';
import { money, fmtDate, fmtDateTime, ORDER_STATUS, ORDER_FLOW, paymentMeta, openBalanceRequests } from '@/lib/format';
import { productImg } from '@/lib/catalogue';
import { Pill, OrderProgress, EmptyState, Modal } from '@/components/ui';
import { useToast } from '@/components/Providers';
import { Card, KV, Skeleton, useConfirm, Initials } from '@/components/admin/common';
import FulfilmentCard from '@/components/admin/FulfilmentCard';
import { ConfirmOrderCard, DriverCard, InvoiceCard, PaymentCard, DeleteOrderCard } from '@/components/admin/OrderCards';
import EmailLogCard from '@/components/admin/EmailLogCard';
import { STATES } from '@/lib/locations';

/** Admin corrects the delivery address (e.g. the customer used their office address by mistake). */
function EditDeliveryAddress({ order, open, onClose }) {
  const save = useStore((s) => s.setOrderDeliveryAddress);
  const toast = useToast();
  const [a, setA] = useState({ line1: '', city: '', state: '', postcode: '' });
  const [err, setErr] = useState('');
  useEffect(() => { if (open) { const o = order.address || {}; setA({ line1: o.line1 || '', city: o.city || '', state: o.state || '', postcode: o.postcode || '' }); setErr(''); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const up = (k) => (e) => setA((x) => ({ ...x, [k]: e.target.value }));
  const pending = order.status === 'pending';
  const submit = async (e) => {
    e.preventDefault();
    if (['line1', 'city', 'state', 'postcode'].some((k) => !String(a[k]).trim())) { setErr('Street, city, state and ZIP are required.'); return; }
    const r = await save(order.id, { ...a, label: order.address?.label || 'Delivery' });
    if (!r.ok) return;
    const x = r.address || {};
    onClose();
    toast({ text: !x.located ? 'Delivery address updated — it could not be found on the map, check the delivery fee.'
      : x.applied ? `Delivery address updated · delivery fee now ${money(x.deliveryFee)}`
        : `Delivery address updated · fee for the new distance would be ${money(x.deliveryFee)} — change it in Edit prices if needed` });
  };
  return (
    <Modal open={open} onClose={onClose} kicker={order.id} title="Edit delivery address" size="max-w-2xl"
      footer={<><button type="button" className="dash-btn dash-btn-ghost" onClick={onClose}>Cancel</button><button type="submit" form="edit-delivery" className="dash-btn dash-btn-navy">Save address</button></>}>
      <form id="edit-delivery" onSubmit={submit} className="grid sm:grid-cols-2 gap-4" noValidate>
        <label className="block sm:col-span-2"><span className="dash-label">Street address *</span><input className="dash-input" value={a.line1} onChange={up('line1')} placeholder="Unit / street" /></label>
        <label className="block"><span className="dash-label">City *</span><input className="dash-input" value={a.city} onChange={up('city')} /></label>
        <div className="grid grid-cols-2 gap-4">
          <label className="block"><span className="dash-label">State *</span><select className="dash-input" value={a.state} onChange={up('state')}><option value="">—</option>{STATES.map((st) => <option key={st}>{st}</option>)}</select></label>
          <label className="block"><span className="dash-label">ZIP code *</span><input className="dash-input" value={a.postcode} onChange={up('postcode')} inputMode="numeric" /></label>
        </div>
        {err && <p className="sm:col-span-2 text-[12.5px] text-[#B4432F]">{err}</p>}
        <p className="sm:col-span-2 text-[12.5px] text-charcoal/55">
          Suppliers stay as assigned; the distance from their warehouses is worked out again. {pending ? 'The delivery fee estimate updates automatically.' : 'Prices are already confirmed, so the delivery fee is not changed — you will see the fee for the new distance and can update it in Edit prices.'} The invoice and driver slip show the new address.
        </p>
      </form>
    </Modal>
  );
}

export default function OrderDetail() {
  const { id } = useParams();
  const ready = useStoreReady();
  const order = useStore((s) => s.orders.find((o) => o.id === id));
  const users = useStore((s) => s.users);
  const updateOrderStatus = useStore((s) => s.updateOrderStatus);
  const setOrderTracking = useStore((s) => s.setOrderTracking);
  const toast = useToast();
  const [ask, dialog] = useConfirm();
  const [note, setNote] = useState('');
  const [tracking, setTracking] = useState('');
  const [editAddr, setEditAddr] = useState(false);
  useEffect(() => { if (order) setTracking(order.tracking || ''); }, [order?.id]); // eslint-disable-line

  if (!ready) return <Skeleton />;
  if (!order) return <EmptyState icon={FileText} title="Order not found" body={`We couldn't find ${id}.`} action={<Link href="/admin/orders" className="dash-btn dash-btn-navy">Back to orders</Link>} />;

  const idx = ORDER_FLOW.indexOf(order.status);
  const next = idx > -1 && idx < ORDER_FLOW.length - 1 ? ORDER_FLOW[idx + 1] : null;
  const customer = users.find((u) => u.id === order.userId);
  const done = ['delivered', 'cancelled'].includes(order.status);

  const move = (status) => {
    const run = async () => {
      if (status === 'shipped' && tracking && tracking !== order.tracking) await setOrderTracking(order.id, tracking);
      const r = await updateOrderStatus(order.id, status, note.trim());
      if (!r.ok) return;
      setNote('');
      toast({ text: `${order.id} marked as ${ORDER_STATUS[status].label.toLowerCase()}` });
    };
    const held = (order.payments || []).some((p) => p.status === 'APPROVED');
    const cardNote = order.paymentMethod === 'card' ? `${held ? ' The card hold is released.' : ''}${order.paid > 0 ? ` ${money(order.paid)} is refunded to the customer's card.` : ''}${openBalanceRequests(order).length ? ' Open payment links are cancelled.' : ''}` : '';
    if (status === 'cancelled') ask({ title: `Cancel ${order.id}?`, body: `Items go back to the supplier warehouses they were taken from and the customer will see the order as cancelled.${cardNote}`, confirm: 'Cancel order', danger: true }, run);
    else run();
  };

  return (
    <div className="print:p-0">
      {dialog}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 print:hidden">
        <div>
          <Link href="/admin/orders" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-charcoal/60 hover:text-navy"><ArrowLeft className="w-4 h-4" /> Orders</Link>
          <div className="flex flex-wrap items-center gap-3 mt-2">
            <h1 className="h-display text-navy text-[2rem]">{order.id}</h1>
            <Pill meta={ORDER_STATUS[order.status]} />
            <Pill meta={paymentMeta(order)} />
            {order.source === 'quote' && <span className="pill bg-[#EEE9F8] text-[#5B3FA0]">From quote</span>}
            {order.paymentMethod === 'card' && order.balanceDue > 0 && order.status !== 'cancelled' && <span className="pill bg-gold-pale text-[#8a6417]">Balance {money(order.balanceDue)} unpaid — can&apos;t ship yet</span>}
            {order.paymentMethod !== 'card' && order.payment === 'partially_paid' && order.status !== 'cancelled' && <span className="pill bg-gold-pale text-[#8a6417]">{money(order.paid)} paid · {money(order.balanceDue)} still owed</span>}
            {order.guest && <span className="pill bg-ivory text-charcoal/70 border border-navy/10">Guest checkout</span>}
            {order.items.some((i) => i.productId && !i.warehouseId) && order.status !== 'cancelled' && <span className="pill bg-[#F8E7E3] text-[#B4432F]">Needs a supplier</span>}
          </div>
          <p className="text-[13px] text-charcoal/55 mt-1">Placed {fmtDateTime(order.createdAt)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="dash-btn dash-btn-ghost" onClick={() => window.print()}><Printer /> Packing slip</button>
          {order.status !== 'cancelled' && <Link href={`/admin/orders/${order.id}/driver-slip`} className="dash-btn dash-btn-ghost"><Truck /> Driver slip</Link>}
          {next && order.status !== 'pending' && <button className="dash-btn dash-btn-navy" onClick={() => move(next)}>Mark as {ORDER_STATUS[next].label} <ArrowRight /></button>}
        </div>
      </div>

      {/* Print header */}
      <div className="hidden print:flex items-center justify-between mb-6">
        <img src="/brand/logo.webp" alt="" className="h-16" />
        <div className="text-right"><p className="font-display text-2xl text-navy">Packing slip</p><p className="text-sm">{order.id} · {fmtDate(order.createdAt)}</p></div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5">
        <div className="space-y-5 min-w-0">
          <Card title="Progress" className="print:hidden"><OrderProgress status={order.status} flow={ORDER_FLOW} /></Card>

          <Card title={`Items (${order.items.length})`} pad={false}>
            <ul className="divide-y divide-navy/5">
              {order.items.map((i, k) => (
                <li key={k} className="flex items-center gap-4 px-5 py-3.5">
                  <img src={i.img ? productImg({ img: i.img }) : '/brand/logo.webp'} alt="" className="w-14 h-14 rounded-xl object-contain bg-ivory border border-navy/5 p-1 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-navy text-[14px] truncate">{i.name}</p>
                    <p className="text-[12px] text-charcoal/55">{i.size}{i.unit ? ` · per ${i.unit}` : ''}</p>
                  </div>
                  <p className="text-[13px] text-charcoal/65 whitespace-nowrap">{i.qty} × {i.price == null ? 'TBC' : money(i.price)}</p>
                  <p className="w-24 text-right font-extrabold text-navy">{i.price == null ? '—' : money(i.qty * i.price)}</p>
                </li>
              ))}
            </ul>
            <div className="px-5 py-4 border-t border-navy/5 bg-ivory/50 rounded-b-[20px]">
              <div className="ml-auto max-w-[280px]">
                <KV k="Subtotal" v={money(order.subtotal)} />
                <KV k={`Delivery${order.deliveryMiles ? ` · ~${Math.round(order.deliveryMiles)} mi` : ''}`} v={order.shipping ? money(order.shipping) : 'Free'} />
                {order.discount > 0 && <KV k="Discount" v={`−${money(order.discount)}`} />}
                {order.cardFee > 0 && <KV k="Card processing fee" v={money(order.cardFee)} />}
                <div className="flex justify-between pt-2 mt-1 border-t border-navy/10"><span className="font-bold text-navy">Total</span><span className="text-lg font-extrabold text-navy">{money(order.total)}</span></div>
              </div>
            </div>
          </Card>

          <FulfilmentCard order={order} />

          <Card title="Timeline" className="print:hidden">
            <ol className="relative">
              {[...order.timeline].reverse().map((t, k) => (
                <li key={k} className="flex gap-3 pb-4 last:pb-0">
                  <span className="mt-0.5">{k === 0 ? <CheckCircle2 className="w-5 h-5 text-emerald" /> : <Circle className="w-5 h-5 text-navy/20" />}</span>
                  <div>
                    <p className="text-[13.5px] font-bold text-navy">{ORDER_STATUS[t.status]?.label || t.status}</p>
                    <p className="text-[12px] text-charcoal/50">{fmtDateTime(t.at)}</p>
                    {t.note && <p className="text-[13px] text-charcoal/70 mt-1">{t.note}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-5">
          {order.status === 'pending' && <ConfirmOrderCard order={order} />}
          {!done && order.status !== 'pending' && (
            <Card title="Update order" className="print:hidden">
              <label className="dash-label">Set status</label>
              <select className="dash-input" value={order.status} onChange={(e) => move(e.target.value)}>
                {[...ORDER_FLOW, 'cancelled'].filter((s) => s !== 'pending').map((s) => <option key={s} value={s}>{ORDER_STATUS[s].label}</option>)}
              </select>
              <label className="dash-label mt-4">Note for timeline (optional)</label>
              <input className="dash-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Dispatched with UPS Ground" />
              <label className="dash-label mt-4">Tracking number</label>
              <div className="flex gap-2">
                <input className="dash-input" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="1Z…" />
                <button className="dash-btn dash-btn-ghost shrink-0" onClick={async () => { const r = await setOrderTracking(order.id, tracking.trim()); if (r.ok) toast({ text: 'Tracking number saved' }); }}><Truck /> Save</button>
              </div>
              {next && <button className="dash-btn dash-btn-navy w-full mt-4" onClick={() => move(next)}>Mark as {ORDER_STATUS[next].label} <ArrowRight /></button>}
              <button className="dash-btn dash-btn-danger w-full mt-2" onClick={() => move('cancelled')}>Cancel order</button>
            </Card>
          )}
          {order.status === 'pending' && <button className="dash-btn dash-btn-danger w-full print:hidden" onClick={() => move('cancelled')}>Cancel order request</button>}
          {!done && order.status !== 'pending' && <ConfirmOrderCard order={order} />}
          <InvoiceCard order={order} />
          <DriverCard order={order} />

          <PaymentCard order={order} />
          <EmailLogCard orderId={order.id} />

          <Card title="Customer">
            <div className="flex items-center gap-3">
              <Initials name={order.customer.name} className="w-11 h-11 text-[13px]" />
              <div className="min-w-0">
                <p className="font-bold text-navy truncate">{order.customer.company || order.customer.name}</p>
                <p className="text-[12.5px] text-charcoal/55 truncate">{order.customer.company ? order.customer.name : order.guest && !order.userId ? 'Guest — no account' : 'Individual'}</p>
              </div>
            </div>
            <div className="mt-3 text-[13px] space-y-1 text-charcoal/75">
              <p className="flex items-center gap-2"><User className="w-4 h-4 text-navy/40" />{order.customer.email}</p>
              {order.customer.phone && <p className="flex items-center gap-2"><User className="w-4 h-4 text-transparent" />{order.customer.phone}</p>}
            </div>
            {customer && <Link href={`/admin/customers/${customer.id}`} className="mt-3 inline-block text-[12.5px] font-bold text-emerald hover:text-navy print:hidden">View customer →</Link>}
          </Card>

          <Card title="Delivery" action={!done && <button type="button" onClick={() => setEditAddr(true)} className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-emerald hover:text-navy print:hidden"><Pencil className="w-3.5 h-3.5" />Edit address</button>}>
            {order.address ? (
              <p className="flex gap-2 text-[13.5px] text-charcoal/80 leading-relaxed"><MapPin className="w-4 h-4 mt-0.5 text-navy/40 shrink-0" />
                <span>{order.address.label && <b className="text-navy">{order.address.label}<br /></b>}{order.address.line1}<br />{order.address.city} {order.address.state} {order.address.postcode}<br />{order.address.country}</span>
              </p>
            ) : <p className="text-[13px] text-charcoal/55">No address on file.</p>}
            {order.billingAddress && (
              <p className="mt-3 pt-3 border-t border-navy/5 flex gap-2 text-[12.5px] text-charcoal/60 leading-relaxed"><Building2 className="w-4 h-4 mt-0.5 text-navy/30 shrink-0" />
                <span><b className="text-charcoal/70">Office (bill to):</b> {order.billingAddress.line1}, {order.billingAddress.city} {order.billingAddress.state} {order.billingAddress.postcode}</span>
              </p>
            )}
            {order.tracking && <p className="mt-3 text-[13px]"><span className="text-charcoal/55">Tracking:</span> <b className="text-navy">{order.tracking}</b></p>}
            {order.notes && <p className="mt-3 text-[13px] bg-ivory rounded-xl p-3"><b className="text-navy">Customer note:</b> {order.notes}</p>}
          </Card>

          <EditDeliveryAddress order={order} open={editAddr} onClose={() => setEditAddr(false)} />

          {order.inquiryId && (
            <Card title="Source" className="print:hidden">
              <p className="text-[13px] text-charcoal/70">Created when the customer {order.paymentMethod === 'card' ? 'paid' : 'accepted'} quote <b className="text-navy">{order.inquiryId}</b>.</p>
              <Link href={`/admin/inquiries/${order.inquiryId}`} className="mt-2 inline-block text-[12.5px] font-bold text-emerald hover:text-navy">Open inquiry →</Link>
            </Card>
          )}

          <DeleteOrderCard order={order} />
        </div>
      </div>
    </div>
  );
}
