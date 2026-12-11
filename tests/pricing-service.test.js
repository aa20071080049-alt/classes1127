import test from "node:test";
import assert from "node:assert/strict";
import { calculateTotal, filterProducts, isTargetMet, matchProductUrl, sortProducts } from "../docs/js/services/pricing-service.js";
import { products, listings } from "../docs/data/catalog.js";
import { createLocalRepository, localRepositoryKey } from "../docs/js/services/local-storage-repository.js";

test("calculated total includes confirmed shipping and coupon", () => {
  const result = calculateTotal({ itemPrice: 10000, shippingFee: 500, shippingStatus: "known", couponInfo: { amount: 1000, confirmed: true } });
  assert.equal(result.total, 9500);
  assert.equal(result.status, "known");
});

test("demo catalog meets the first-release coverage baseline", () => {
  assert.equal(products.length, 10);
  const comparable = products.filter((product) => {
    const platforms = new Set(listings.filter((listing) => listing.productId === product.id).map((listing) => listing.platformId));
    return platforms.has("momo") && platforms.has("pchome");
  });
  assert.ok(comparable.length >= 3);
});

test("unknown shipping never becomes a zero shipping fee", () => {
  const result = calculateTotal({ itemPrice: 10000, shippingFee: null, shippingStatus: "unknown", couponInfo: null });
  assert.equal(result.total, null);
  assert.equal(result.reason, "運費未確認");
});

test("manual coupon replaces sample coupon and is bounded by the item price", () => {
  const listing = { itemPrice: 10000, shippingFee: 500, shippingStatus: "known", couponInfo: { amount: 900, confirmed: true } };
  assert.equal(calculateTotal(listing, 1000).total, 9500);
  assert.equal(calculateTotal(listing, 20000).total, 500);
});

test("an unknown total cannot trigger a price target", () => {
  const listing = { itemPrice: 9000, shippingFee: null, shippingStatus: "unknown" };
  assert.equal(isTargetMet(listing, 15000), false);
});

test("must-have television filters do not treat unknown warranty as a match", () => {
  const result = filterProducts(products, listings, {
    query: "", budget: "", sizeInches: "", requiredApps: true,
    requiredProjection: true, requiredWarranty: true
  });
  assert.equal(result.some((product) => product.id === "tv-007"), false);
  assert.equal(result.every((product) => product.appSupport && product.phoneProjection && product.warrantyKnown), true);
});

test("price sorting puts known totals first and sorts lowest first", () => {
  const ordered = sortProducts(products, listings, "price");
  const firstPrice = Math.min(...listings.filter((listing) => listing.productId === ordered[0].id && listing.shippingStatus === "known")
    .map((listing) => calculateTotal(listing).total));
  const laterPrice = Math.min(...listings.filter((listing) => listing.productId === ordered[1].id && listing.shippingStatus === "known")
    .map((listing) => calculateTotal(listing).total));
  assert.ok(firstPrice <= laterPrice);
  assert.ok(ordered.some((product) => product.id === "tv-007"));
});

test("platform URL matching rejects unsupported domains and reads platform search terms", () => {
  assert.equal(matchProductUrl("https://example.com/?q=TV", listings).status, "unsupported");
  const exact = matchProductUrl("https://ecshweb.pchome.com.tw/search/v3.3/all/results?q=CY-65Q4", listings);
  assert.equal(exact.status, "matched");
  assert.equal(exact.listing.productId, "tv-001");
  const result = matchProductUrl("https://ecshweb.pchome.com.tw/search/v3.3/all/results?q=UNKNOWN-MODEL", listings);
  assert.equal(result.status, "search");
  assert.equal(result.query, "UNKNOWN-MODEL");
});

test("mock repository requires a demo sign-in and avoids duplicate price notices", () => {
  const data = new Map();
  const storage = { getItem: (key) => data.get(key) || null, setItem: (key, value) => data.set(key, value) };
  const repository = createLocalRepository(storage);
  assert.throws(() => repository.saveWatch({ productId: "tv-001", targetTotal: 10000 }), /登入/);
  repository.signInDemo();
  const watch = repository.saveWatch({ productId: "tv-001", listingIds: ["m-001"], targetTotal: 10000 });
  assert.ok(watch.id);
  repository.updateWatch(watch.id, { active: false });
  assert.equal(repository.getWatchlist()[0].active, false);
  repository.updateWatch(watch.id, { active: true });
  assert.equal(repository.getWatchlist()[0].active, true);
  const notice = { watchId: watch.id, snapshotId: "snap-1", productId: "tv-001", listingId: "m-001", triggeredTotal: 9500 };
  assert.ok(repository.addNotification(notice));
  assert.equal(repository.addNotification(notice), null);
  assert.equal(repository.getNotifications().length, 1);
  const afterReload = createLocalRepository(storage);
  assert.equal(afterReload.getUser().uid, "demo-google-user");
  assert.equal(afterReload.getWatchlist().length, 1);
  assert.ok(data.has(localRepositoryKey));
});
