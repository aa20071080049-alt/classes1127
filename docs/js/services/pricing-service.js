export function calculateTotal(listing, manualCouponAmount = null) {
  if (!listing || !Number.isFinite(listing.itemPrice) || listing.itemPrice < 0) {
    return { total: null, itemPrice: null, shippingFee: null, couponAmount: 0, status: "unknown", reason: "商品價格未確認" };
  }
  if (listing.shippingStatus !== "known" || !Number.isFinite(listing.shippingFee) || listing.shippingFee < 0) {
    return { total: null, itemPrice: listing.itemPrice, shippingFee: null, couponAmount: 0, status: "unknown", reason: "運費未確認" };
  }
  const baseCoupon = listing.couponInfo && listing.couponInfo.confirmed ? listing.couponInfo.amount : 0;
  const couponAmount = Number.isFinite(manualCouponAmount) ? Math.max(0, Math.min(manualCouponAmount, listing.itemPrice)) : baseCoupon;
  return {
    total: Math.max(0, listing.itemPrice + listing.shippingFee - couponAmount),
    itemPrice: listing.itemPrice,
    shippingFee: listing.shippingFee,
    couponAmount,
    couponSource: Number.isFinite(manualCouponAmount) ? "manual" : (baseCoupon > 0 ? "demo" : null),
    status: "known",
    reason: null
  };
}

export function getOfferSummary(product, listings, couponOverrides = {}) {
  const offers = listings.filter((listing) => listing.productId === product.id).map((listing) => ({
    listing,
    price: calculateTotal(listing, couponOverrides[listing.id])
  }));
  const known = offers.filter((offer) => offer.price.total !== null).sort((a, b) => a.price.total - b.price.total);
  const best = known[0] || null;
  const bestRating = offers.slice().sort((a, b) => b.listing.rating - a.listing.rating || b.listing.reviewCount - a.listing.reviewCount)[0];
  return { offers, knownOffers: known, best, bestRating, hasUnknown: offers.some((offer) => offer.price.total === null) };
}

export function filterProducts(products, listings, criteria, couponOverrides = {}) {
  const query = String(criteria.query || "").trim().toLocaleLowerCase();
  return products.filter((product) => {
    if (query) {
      const searchable = [product.brand, product.model, product.title].join(" ").toLocaleLowerCase();
      if (!searchable.includes(query)) return false;
    }
    if (criteria.sizeInches && product.sizeInches !== Number(criteria.sizeInches)) return false;
    if (criteria.only4k && product.resolution !== "4K UHD") return false;
    if (criteria.requiredApps && product.appSupport !== true) return false;
    if (criteria.requiredProjection && product.phoneProjection !== true) return false;
    if (criteria.requiredWarranty && product.warrantyKnown !== true) return false;
    if (criteria.budget) {
      const summary = getOfferSummary(product, listings, couponOverrides);
      if (!summary.best || summary.best.price.total > Number(criteria.budget)) return false;
    }
    return true;
  });
}

export function sortProducts(products, listings, sort = "price", couponOverrides = {}) {
  return products.slice().sort((a, b) => {
    const aSummary = getOfferSummary(a, listings, couponOverrides);
    const bSummary = getOfferSummary(b, listings, couponOverrides);
    if (sort === "rating") {
      const aRating = aSummary.bestRating ? aSummary.bestRating.listing.rating : 0;
      const bRating = bSummary.bestRating ? bSummary.bestRating.listing.rating : 0;
      const aCount = aSummary.bestRating ? aSummary.bestRating.listing.reviewCount : 0;
      const bCount = bSummary.bestRating ? bSummary.bestRating.listing.reviewCount : 0;
      return bRating - aRating || bCount - aCount || comparePrice(aSummary, bSummary);
    }
    return comparePrice(aSummary, bSummary);
  });
}

function comparePrice(aSummary, bSummary) {
  const aPrice = aSummary.best ? aSummary.best.price.total : Infinity;
  const bPrice = bSummary.best ? bSummary.best.price.total : Infinity;
  if (aPrice !== bPrice) return aPrice - bPrice;
  const aRating = aSummary.bestRating ? aSummary.bestRating.listing.rating : 0;
  const bRating = bSummary.bestRating ? bSummary.bestRating.listing.rating : 0;
  const aCount = aSummary.bestRating ? aSummary.bestRating.listing.reviewCount : 0;
  const bCount = bSummary.bestRating ? bSummary.bestRating.listing.reviewCount : 0;
  return bRating - aRating || bCount - aCount;
}

export function isTargetMet(listing, targetTotal, manualCouponAmount = null) {
  if (!Number.isFinite(targetTotal) || targetTotal < 0) return false;
  const result = calculateTotal(listing, manualCouponAmount);
  return result.total !== null && result.total <= targetTotal;
}

export function matchProductUrl(input, listings) {
  let url;
  try { url = new URL(String(input || "").trim()); } catch { return { status: "invalid" }; }
  const host = url.hostname.toLocaleLowerCase();
  const supported = host === "momoshop.com.tw" || host.endsWith(".momoshop.com.tw") ||
    host === "pchome.com.tw" || host.endsWith(".pchome.com.tw");
  if (!supported) return { status: "unsupported" };
  const normalized = url.origin + url.pathname + (url.search ? url.search : "");
  const found = listings.find((listing) => {
    try {
      const candidate = new URL(listing.sourceUrl);
      return candidate.hostname === url.hostname && candidate.pathname === url.pathname &&
        candidate.searchParams.get("keyword") === url.searchParams.get("keyword") &&
        candidate.searchParams.get("q") === url.searchParams.get("q");
    } catch { return false; }
  });
  if (found) return { status: "matched", listing: found };
  const query = url.searchParams.get("keyword") || url.searchParams.get("q");
  return query ? { status: "search", query: query.trim(), url: normalized } : { status: "not-found" };
}
