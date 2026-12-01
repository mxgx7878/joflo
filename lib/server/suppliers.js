// Supplier accounts — permanent delete by the admin.
import { prisma } from './db';
import { fail } from './http';

const OPEN = ['pending', 'confirmed', 'packed', 'shipped'];

/**
 * Permanently delete a supplier account (any status: pending, active, suspended).
 * Removed with it (database cascades): login, warehouses, their stock, supplier listings (offers)
 * and their product requests. Kept: past orders (items keep their name / price; the supplier shows as
 * "Deleted supplier"), stock history, and catalogue products already approved from their requests.
 * Blocked while an open order still has lines routed to them — reassign or finish those first.
 */
export async function deleteSupplier(id, adminId) {
  const u = await prisma.user.findUnique({ where: { id }, include: { warehouses: { select: { id: true } } } });
  if (!u || u.role !== 'vendor') fail(404, 'Supplier not found.');
  if (u.id === adminId) fail(400, 'You cannot delete your own account.');
  if (u.isHouse || u.type === 'house') fail(400, 'JOLOF TRADE CENTER’s own stock account can’t be deleted.');

  const whIds = u.warehouses.map((w) => w.id);
  const open = await prisma.order.findMany({
    where: {
      status: { in: OPEN },
      OR: [{ items: { some: { vendorId: u.id } } }, ...(whIds.length ? [{ fulfilments: { some: { warehouseId: { in: whIds }, status: { not: 'delivered' } } } }] : [])],
    },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  if (open.length) {
    const ids = open.map((o) => o.id);
    fail(409, `${u.company || u.name} still has ${ids.length} open order${ids.length > 1 ? 's' : ''} (${ids.slice(0, 5).join(', ')}${ids.length > 5 ? ', …' : ''}). Reassign those shipments to another warehouse or finish the orders, then delete.`);
  }

  await prisma.user.delete({ where: { id: u.id } });
  return { deleted: true, name: u.company || u.name };
}
