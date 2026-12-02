import { route, body, fail, str } from '@/lib/server/http';
import { prisma } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { resolveAddress } from '@/lib/server/maps';
import { withState } from '@/lib/server/respond';

/**
 * Create or update an address (send id to update).
 *   kind 'delivery' (default) → the delivery address book used at checkout; one of them is the default.
 *   kind 'office'             → the business / billing address. One per account: saving a new one replaces it.
 */
export const POST = route(async (req) => {
  const u = await requireUser();
  const a = await body(req);
  const data = {};
  ['label', 'line1', 'city', 'postcode', 'country'].forEach((k) => { if (a[k] !== undefined) data[k] = str(a[k], 160); });
  if (a.state !== undefined) data.state = str(a.state, 4).toUpperCase();
  let id = a.id;
  let kind;
  if (id) {
    const cur = u.addresses.find((x) => x.id === id);
    if (!cur) fail(404, 'Address not found.');
    kind = cur.kind;
    if (['line1', 'city', 'state', 'postcode'].some((k) => data[k] !== undefined && data[k] !== cur[k])) {
      const g = await resolveAddress({ ...cur, ...data });
      Object.assign(data, { lat: g?.lat ?? null, lng: g?.lng ?? null });
    }
    await prisma.address.update({ where: { id }, data });
  } else {
    kind = a.kind === 'office' ? 'office' : 'delivery';
    if (!data.line1 || !data.city || !data.state || !data.postcode) fail(400, 'Street, city, state and ZIP are required.');
    const office = kind === 'office' ? u.addresses.find((x) => x.kind === 'office') : null;
    const g = await resolveAddress(data);
    const row = { ...data, label: data.label || (kind === 'office' ? 'Office' : 'Delivery'), lat: g?.lat ?? null, lng: g?.lng ?? null };
    if (office) {
      id = office.id;
      await prisma.address.update({ where: { id }, data: row });
    } else {
      id = (await prisma.address.create({ data: { ...row, kind, userId: u.id, isDefault: false } })).id;
    }
  }
  if (kind === 'delivery' && (a.isDefault || !u.addresses.some((x) => x.kind === 'delivery' && x.isDefault && x.id !== id))) {
    await prisma.address.updateMany({ where: { userId: u.id, kind: 'delivery' }, data: { isDefault: false } });
    await prisma.address.update({ where: { id }, data: { isDefault: true } });
  }
  return withState({ id });
});

export const DELETE = route(async (req) => {
  const u = await requireUser();
  const id = new URL(req.url).searchParams.get('id');
  const cur = u.addresses.find((x) => x.id === id);
  if (!cur) fail(404, 'Address not found.');
  await prisma.address.delete({ where: { id } });
  if (cur.isDefault && cur.kind === 'delivery') {
    const next = await prisma.address.findFirst({ where: { userId: u.id, kind: 'delivery' } });
    if (next) await prisma.address.update({ where: { id: next.id }, data: { isDefault: true } });
  }
  return withState();
});
