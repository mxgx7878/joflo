'use client';
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useStore } from '@/lib/store';
import { Modal } from '@/components/ui';
import { useToast } from '@/components/Providers';

/**
 * "Delete permanently" for a supplier account. The admin types the supplier's name to confirm.
 * supplier = { v, warehouses, offers, units, open } from useSuppliers(), or null when closed.
 */
export default function DeleteSupplierDialog({ supplier, onClose, onDeleted }) {
  const deleteSupplier = useStore((s) => s.deleteSupplier);
  const toast = useToast();
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setTyped(''); setErr(''); setBusy(false); }, [supplier?.v?.id]);

  const v = supplier?.v;
  const name = (v?.company || v?.name || '').trim();
  const match = typed.trim().toLowerCase() === name.toLowerCase();

  const go = async () => {
    if (!match || busy) return;
    setBusy(true);
    setErr('');
    const r = await deleteSupplier(v.id);
    setBusy(false);
    if (!r.ok) { setErr(r.error || 'Could not delete this supplier.'); return; }
    toast({ text: `${name} deleted permanently` });
    onClose();
    onDeleted?.();
  };

  return (
    <Modal open={!!supplier} onClose={onClose} kicker="Delete permanently" title={name ? `Delete ${name}?` : ''} size="max-w-md"
      footer={<>
        <button className="dash-btn dash-btn-ghost" onClick={onClose}>Cancel</button>
        <button className="dash-btn bg-[#B4432F] text-white hover:bg-[#93351f] disabled:opacity-50" disabled={!match || busy} onClick={go}><Trash2 /> {busy ? 'Deleting…' : 'Delete permanently'}</button>
      </>}>
      {supplier && (
        <div className="space-y-4 text-[13.5px] text-charcoal/70">
          <p>This can’t be undone. It removes the supplier’s login, their {supplier.warehouses.length} warehouse{supplier.warehouses.length === 1 ? '' : 's'}, {supplier.offers.length} product listing{supplier.offers.length === 1 ? '' : 's'} and {supplier.units.toLocaleString()} unit{supplier.units === 1 ? '' : 's'} of stock.</p>
          <p>Past orders stay in your records (shown as “Deleted supplier”), and products already approved into the catalogue stay. To keep everything and just stop orders, use <b>Suspend</b> instead.</p>
          {supplier.open > 0 && <p className="rounded-xl bg-gold-pale text-[#6d4f12] px-3 py-2 font-semibold">They have {supplier.open} open shipment{supplier.open > 1 ? 's' : ''} — reassign or finish {supplier.open > 1 ? 'them' : 'it'} first, or the delete will be refused.</p>}
          <label className="block">
            <span className="dash-label">Type <b className="text-navy normal-case tracking-normal">{name}</b> to confirm</span>
            <input className="dash-input" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} autoComplete="off" />
          </label>
          {err && <p role="alert" className="rounded-xl bg-[#F8E7E3] text-[#B4432F] px-3 py-2 font-semibold">{err}</p>}
        </div>
      )}
    </Modal>
  );
}
