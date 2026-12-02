// Everything the UI needs, shaped exactly like the old demo store and scoped to who is asking:
//   public    → catalogue only (prices hidden when "Show pricing" is off)
//   customer  → + their own orders, quotes and invoices (no supplier / warehouse details)
//   supplier  → + their warehouses, offers, product requests and THEIR share of orders
//                (no customer name, contact, address or retail prices)
//   admin     → everything
import { prisma } from './db';
import { getSettings } from './settings';
import { getLocation } from '../locations';
import { geoOf } from '../usgeo';
import { mapsEnabled } from './maps';
import { squarePublicConfig } from './square';
import { netPaid, refundedTotal, openBalance, requestOut, payUrl, isOnDelivery, cashPaid, cashBalance } from './payments';
import { smtpConfigured } from './mail';
import { cardFeeConfig } from '../cardfee';
import { soldOutRule } from '../format';

const iso = (d) => (d ? new Date(d).toISOString() : null);

export const userOut = (u) => u && ({
  id: u.id, role: u.role, type: u.type, name: u.name, email: u.email, phone: u.phone, company: u.company, abn: u.abn,
  businessType: u.businessType, status: u.status, isHouse: u.isHouse, createdAt: iso(u.createdAt),
  addresses: (u.addresses || []).map((a) => ({ id: a.id, kind: a.kind || 'delivery', label: a.label, line1: a.line1, city: a.city, state: a.state, postcode: a.postcode, country: a.country, isDefault: a.isDefault })),
});

const warehouseOut = (w) => ({
  id: w.id, vendorId: w.vendorId, name: w.name, line1: w.line1, city: w.city, state: w.state, postcode: w.postcode,
  suburb: [w.city, w.state].filter(Boolean).join(', '), locationId: w.locationId, lat: w.lat, lng: w.lng, active: w.active,
});

const locOut = (o) => {
  const a = o.address || {};
  const metro = getLocation(o.locationId);
  if (!a.city && !metro) return null;
  const g = geoOf(a);
  return {
    id: o.locationId, city: a.city || metro?.city, state: a.state || metro?.state, lat: o.lat ?? metro?.lat, lng: o.lng ?? metro?.lng,
    zip: g.zip, borough: g.borough, county: g.county,
  };
};

/** Square card payments on an order, safe for the browser (newest first). */
const paymentOut = (p) => ({ id: p.id, kind: p.kind, requestId: p.requestId, status: p.status, amount: p.amount, refunded: p.refunded, brand: p.cardBrand, last4: p.last4, receiptUrl: p.receiptUrl, holdUntil: iso(p.delayedUntil), at: iso(p.createdAt) });
/** Cash / check money recorded by an admin (newest first). Voided rows stay visible, marked as voided. */
const cashOut = (p) => ({
  id: p.id, method: p.method, amount: p.amount, checkNumber: p.checkNumber, receivedAt: iso(p.receivedAt), note: p.note, by: p.createdBy, at: iso(p.createdAt),
  voided: !!p.voidedAt, voidedAt: iso(p.voidedAt), voidedBy: p.voidedBy, voidReason: p.voidReason,
});
/** Paid so far + still owed. Card: net Square charges, open balance links. Cash / check: recorded payments, total − paid. */
function moneyOut(o) {
  if (isOnDelivery(o.paymentMethod)) {
    const rows = o.cashPayments || [];
    const paid = cashPaid(rows);
    return { paid, refunded: 0, balanceDue: o.status === 'cancelled' ? 0 : cashBalance(o, rows), overpaid: Math.max(0, Math.round((paid - o.total) * 100) / 100) };
  }
  return { paid: netPaid(o.payments || []), refunded: refundedTotal(o.payments || []), balanceDue: openBalance(o.requests || []), overpaid: 0 };
}
const cardOut = (o) => {
  const p = (o.payments || [])[0];
  return p ? paymentOut(p) : null;
};

function orderOut(o, { drivers } = {}) {
  const driver = o.driverId && drivers ? drivers.get(o.driverId) : null;
  return {
    id: o.id, userId: o.userId, guest: o.guest, customer: o.customer, address: o.address, billingAddress: o.billingAddress || null, location: locOut(o),
    status: o.status, payment: o.payment, paymentMethod: o.paymentMethod, source: o.source, inquiryId: o.inquiryId, notes: o.notes, tracking: o.tracking,
    subtotal: o.subtotal, shipping: o.deliveryFee, deliveryMiles: o.deliveryMiles, discount: o.discount, cardFee: o.cardFee || 0, total: o.total,
    priceConfirmed: o.status !== 'pending' && o.status !== 'cancelled' ? true : o.status === 'cancelled' ? !!o.confirmedAt : false,
    driverId: o.driverId, driver: driver ? { id: driver.id, name: driver.name, phone: driver.phone, vehicle: driver.vehicle, plate: driver.plate } : null,
    timeline: o.timeline, events: o.events, declinedBy: o.declinedBy, createdAt: iso(o.createdAt), confirmedAt: iso(o.confirmedAt),
    invoiceId: o.invoice?.id || null,
    card: cardOut(o),
    payments: (o.payments || []).map(paymentOut),
    ...moneyOut(o),
    cashPayments: (o.cashPayments || []).map(cashOut),
    requests: (o.requests || []).map((r) => requestOut(r)),
    items: o.items.map((i) => ({ id: i.id, productId: i.productId, name: i.name, size: i.size, img: i.img, unit: i.unit, qty: i.qty, price: i.price, vendorId: i.vendorId, warehouseId: i.warehouseId, distanceKm: i.distanceMi })),
    fulfilments: Object.fromEntries(o.fulfilments.map((f) => [f.warehouseId, { status: f.status, tracking: f.tracking, at: iso(f.at), miles: f.miles, fee: f.fee }])),
  };
}

/** Customer view: the order comes from JOLOF TRADE CENTER — no supplier, warehouse or routing details. */
function customerOrder(o, opts) {
  const x = orderOut(o, opts);
  // while JOLOF hasn't confirmed, prices shown are the catalogue prices at the time of the request
  return {
    ...x, events: [], declinedBy: [], fulfilments: {},
    // payments received (voided entries and who recorded them are internal)
    cashPayments: x.cashPayments.filter((p) => !p.voided).map(({ id, method, amount, checkNumber, receivedAt, at }) => ({ id, method, amount, checkNumber, receivedAt, at })),
    driver: x.driver && ['shipped', 'delivered'].includes(x.status) ? { name: x.driver.name, phone: x.driver.phone, vehicle: x.driver.vehicle } : null,
    items: x.items.map(({ vendorId, warehouseId, distanceKm, ...rest }) => rest),
  };
}

/** Supplier view: only their lines, valued at their own supply price, and no customer details. */
function supplierOrder(o, vendorId, costs, myWh) {
  const x = orderOut(o);
  const items = x.items.filter((i) => i.vendorId === vendorId).map((i) => ({ ...i, price: costs.get(`${vendorId}|${i.productId}`) ?? null }));
  if (!items.length) return null;
  const fulfilments = Object.fromEntries(Object.entries(x.fulfilments).filter(([w]) => myWh.has(w)));
  const others = Object.keys(x.fulfilments).length - Object.keys(fulfilments).length + (x.items.some((i) => i.productId && !i.warehouseId) ? 1 : 0);
  return {
    id: x.id, status: x.status, createdAt: x.createdAt, guest: false, customer: null, address: null, location: null, notes: '',
    items, fulfilments, otherParts: Math.max(0, others), tracking: '', timeline: [], events: [], subtotal: 0, shipping: 0, total: 0,
    payment: x.payment, paymentMethod: x.paymentMethod, source: x.source,
  };
}

/** One order as its customer sees it (used for the guest confirmation page). */
export async function orderForCustomer(id) {
  const o = await prisma.order.findUnique({ where: { id }, include: { items: { orderBy: { sort: 'asc' } }, fulfilments: true, invoice: true, payments: { orderBy: { createdAt: 'desc' } }, requests: { orderBy: { createdAt: 'desc' } }, cashPayments: { orderBy: { createdAt: 'desc' } } } });
  return o ? customerOrder(o, {}) : null;
}

function inquiryOut(q, { internal, links }) {
  const link = links?.get(q.id);
  return {
    id: q.id, type: q.type, userId: q.userId, name: q.name, company: q.company, email: q.email, phone: q.phone, dept: q.dept, message: q.message,
    items: q.items, trade: q.trade, address: q.address, status: q.status, notes: internal ? q.notes : [], quote: q.quote, orderId: q.orderId, createdAt: iso(q.createdAt),
    // private link to review & pay the current quote
    payRequest: link ? { id: link.id, token: link.token, amount: link.amount, ...(internal ? { url: payUrl(link.token) } : {}) } : null,
  };
}

/** Open quote payment links by inquiry id. */
async function quoteLinks(ids) {
  if (!ids.length) return new Map();
  const rows = await prisma.paymentRequest.findMany({ where: { inquiryId: { in: ids }, kind: 'quote', status: 'open' }, orderBy: { createdAt: 'desc' } });
  const m = new Map();
  rows.forEach((r) => { if (!m.has(r.inquiryId)) m.set(r.inquiryId, r); });
  return m;
}

const invoiceOut = (v) => ({ id: v.id, orderId: v.orderId, billTo: v.billTo, shipTo: v.shipTo, lines: v.lines, subtotal: v.subtotal, deliveryFee: v.deliveryFee, discount: v.discount, cardFee: v.cardFee || 0, total: v.total, status: v.status, notes: v.notes, issuedAt: iso(v.issuedAt), dueAt: iso(v.dueAt) });

export async function buildState(user) {
  const role = user?.role || 'public';
  const admin = role === 'admin';
  const vendor = role === 'vendor';
  const settings = await getSettings();

  const [departments, categories, products, commodities, offerRows, levels, activeVendors, activeOffers] = await Promise.all([
    prisma.department.findMany({ orderBy: [{ sort: 'asc' }, { name: 'asc' }] }),
    prisma.category.findMany({ orderBy: [{ sort: 'asc' }, { name: 'asc' }], include: { department: true } }),
    prisma.product.findMany({ orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }], include: { category: { include: { department: true } } } }),
    prisma.commodity.findMany({ orderBy: { sort: 'asc' } }),
    admin || vendor ? prisma.supplierOffer.findMany(admin ? {} : { where: { vendorId: user.id } }) : [],
    prisma.stockLevel.findMany({ include: { warehouse: { select: { vendorId: true, active: true } } } }),
    prisma.user.findMany({ where: { role: 'vendor', status: 'active' }, select: { id: true } }),
    prisma.supplierOffer.findMany({ where: { status: 'active' }, select: { vendorId: true, productId: true } }),
  ]);

  // storefront stock = what approved suppliers hold in active warehouses on active offers
  const live = new Set(activeVendors.map((v) => v.id));
  const offerActive = new Set(activeOffers.map((o) => `${o.vendorId}|${o.productId}`));
  const totals = {};
  levels.forEach((l) => {
    if (!l.warehouse.active || !live.has(l.warehouse.vendorId) || !offerActive.has(`${l.warehouse.vendorId}|${l.productId}`)) return;
    totals[l.productId] = (totals[l.productId] || 0) + l.qty;
  });
  const hidePrices = !admin && !settings.showPricing;

  const productList = products
    .filter((p) => admin || vendor || (p.status === 'active' && p.category.status !== 'hidden' && p.category.department.status !== 'hidden'))
    .map((p) => ({
      id: p.id, sku: p.sku, dept: p.category.department.name, departmentId: p.category.departmentId, cat: p.category.name, categoryId: p.categoryId, brand: p.brand || undefined, name: p.name, size: p.size, pack: p.pack,
      price: hidePrices ? null : p.price, hasPrice: p.price != null, img: p.img, desc: p.desc, tag: p.tag || undefined, real: p.real,
      stock: totals[p.id] || 0, lowStock: p.lowStock, moq: p.moq, status: p.status, featured: p.featured, bestSeller: p.bestSeller,
      // outOfStock = the admin's switch · soldOut = can't go in the cart right now (switch on, or no live stock left)
      outOfStock: p.outOfStock, soldOut: soldOutRule(p, totals[p.id] || 0),
      newArrival: p.newArrival, recommended: p.recommended, source: p.source, createdAt: iso(p.createdAt),
      expiryDate: p.expiryDate ? p.expiryDate.toISOString().slice(0, 10) : null,
    }));

  const square = squarePublicConfig();
  // what checkout can offer right now: card needs the setting on AND the Square keys present
  // cash on delivery is the fallback whenever nothing else is available
  const cardOn = !!settings.payments?.card && square.enabled;
  // one offline option: "Cash / check on delivery" (an older saved 'check' switch counts towards it)
  const codOn = settings.payments?.cod !== false || settings.payments?.check === true || !cardOn;
  const payments = { card: cardOn, cod: codOn, check: false, cardFee: cardFeeConfig(settings.payments?.cardFee) };
  const state = {
    me: userOut(user),
    sessionUserId: user?.id || null,
    settings: admin
      ? { ...settings, mapsEnabled: mapsEnabled(), squareEnabled: square.enabled, squareEnvironment: square.environment, checkoutPayments: payments, smtpConfigured: smtpConfigured() }
      : { showPricing: settings.showPricing, delivery: settings.delivery, store: settings.store, invoice: { dueDays: settings.invoice.dueDays, payTo: settings.invoice.payTo, checkNote: settings.invoice.checkNote, footer: settings.invoice.footer }, checkoutPayments: payments },
    departments: departments.filter((d) => admin || vendor || d.status !== 'hidden').map((d) => ({ id: d.id, name: d.name, slug: d.slug, kind: d.kind, tagline: d.tagline, description: d.description, image: d.image, status: d.status, sort: d.sort })),
    categories: categories.filter((c) => admin || vendor || c.department.status !== 'hidden')
      .map((c) => ({ id: c.id, dept: c.department.name, departmentId: c.departmentId, name: c.name, status: c.department.status === 'coming_soon' && c.status === 'active' ? 'coming_soon' : c.status })),
    products: productList,
    commodities: commodities.map((c) => ({ ...c })),
    users: user ? [userOut(user)] : [],
    orders: [], inquiries: [], invoices: [], warehouses: [], offers: [], stockLog: [], subscribers: [], drivers: [], productRequests: [],
  };

  const stockByOffer = (o) => Object.fromEntries(levels.filter((l) => l.productId === o.productId && l.warehouse.vendorId === o.vendorId).map((l) => [l.warehouseId, l.qty]));
  const orderInclude = { items: { orderBy: { sort: 'asc' } }, fulfilments: true, invoice: true, payments: { orderBy: { createdAt: 'desc' } }, requests: { orderBy: { createdAt: 'desc' } }, cashPayments: { orderBy: { createdAt: 'desc' } } };

  if (admin) {
    const [users, warehouses, orders, inquiries, invoices, stockLog, subscribers, drivers, requests] = await Promise.all([
      prisma.user.findMany({ include: { addresses: true }, orderBy: { createdAt: 'asc' } }),
      prisma.warehouse.findMany({ orderBy: { createdAt: 'asc' } }),
      prisma.order.findMany({ include: orderInclude, orderBy: { createdAt: 'desc' } }),
      prisma.inquiry.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.invoice.findMany({ orderBy: { issuedAt: 'desc' } }),
      prisma.stockLog.findMany({ orderBy: { at: 'desc' }, take: 400 }),
      prisma.subscriber.findMany({ orderBy: { at: 'desc' } }),
      prisma.driver.findMany({ orderBy: { createdAt: 'asc' } }),
      prisma.productRequest.findMany({ orderBy: { createdAt: 'desc' }, include: { category: { include: { department: true } }, vendor: { select: { company: true } } } }),
    ]);
    const dmap = new Map(drivers.map((d) => [d.id, d]));
    const links = await quoteLinks(inquiries.filter((q) => q.status === 'quoted').map((q) => q.id));
    Object.assign(state, {
      users: users.map(userOut),
      warehouses: warehouses.map(warehouseOut),
      offers: offerRows.map((o) => ({ id: o.id, vendorId: o.vendorId, productId: o.productId, cost: o.cost, status: o.status, updatedAt: iso(o.updatedAt), stock: stockByOffer(o) })),
      orders: orders.map((o) => orderOut(o, { drivers: dmap })),
      inquiries: inquiries.map((q) => inquiryOut(q, { internal: true, links })),
      invoices: invoices.map(invoiceOut),
      stockLog: stockLog.map((l) => ({ ...l, at: iso(l.at) })),
      subscribers: subscribers.map((s) => ({ email: s.email, at: iso(s.at) })),
      drivers: drivers.map((d) => ({ ...d, createdAt: iso(d.createdAt) })),
      productRequests: requests.map((r) => ({ ...r, dept: r.category.department.name, cat: r.category.name, company: r.vendor.company, category: undefined, vendor: undefined, createdAt: iso(r.createdAt), reviewedAt: iso(r.reviewedAt) })),
    });
  } else if (vendor) {
    const [warehouses, requests] = await Promise.all([
      prisma.warehouse.findMany({ where: { vendorId: user.id }, orderBy: { createdAt: 'asc' } }),
      prisma.productRequest.findMany({ where: { vendorId: user.id }, orderBy: { createdAt: 'desc' }, include: { category: { include: { department: true } } } }),
    ]);
    const myWh = new Set(warehouses.map((w) => w.id));
    const orders = await prisma.order.findMany({ where: { items: { some: { vendorId: user.id } } }, include: orderInclude, orderBy: { createdAt: 'desc' } });
    const costs = new Map(offerRows.map((o) => [`${o.vendorId}|${o.productId}`, o.cost]));
    Object.assign(state, {
      warehouses: warehouses.map(warehouseOut),
      offers: offerRows.map((o) => ({ id: o.id, vendorId: o.vendorId, productId: o.productId, cost: o.cost, status: o.status, updatedAt: iso(o.updatedAt), stock: stockByOffer(o) })),
      orders: orders.map((o) => supplierOrder(o, user.id, costs, myWh)).filter(Boolean),
      productRequests: requests.map((r) => ({ ...r, dept: r.category.department.name, cat: r.category.name, category: undefined, createdAt: iso(r.createdAt), reviewedAt: iso(r.reviewedAt) })),
    });
  } else if (user) {
    const [orders, inquiries, drivers] = await Promise.all([
      prisma.order.findMany({ where: { userId: user.id }, include: orderInclude, orderBy: { createdAt: 'desc' } }),
      prisma.inquiry.findMany({ where: { OR: [{ userId: user.id }, { email: { equals: user.email, mode: 'insensitive' } }] }, orderBy: { createdAt: 'desc' } }),
      prisma.driver.findMany(),
    ]);
    const dmap = new Map(drivers.map((d) => [d.id, d]));
    state.orders = orders.map((o) => customerOrder(o, { drivers: dmap }));
    const links = await quoteLinks(inquiries.filter((q) => q.status === 'quoted').map((q) => q.id));
    state.inquiries = inquiries.map((q) => inquiryOut(q, { internal: false, links }));
    state.invoices = orders.filter((o) => o.invoice && o.invoice.status !== 'void').map((o) => invoiceOut(o.invoice));
  }
  return state;
}
