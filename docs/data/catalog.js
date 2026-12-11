const momoSearch = (model) => "https://www.momoshop.com.tw/search/searchShop.jsp?keyword=" + encodeURIComponent(model);
const pchomeSearch = (model) => "https://ecshweb.pchome.com.tw/search/v3.3/all/results?q=" + encodeURIComponent(model);

export const products = [
  { id: "tv-001", brand: "澄映", model: "CY-65Q4", title: "澄映 65 吋 4K 智慧電視", sizeInches: 65, resolution: "4K UHD", appSupport: true, phoneProjection: true, warrantyType: "原廠保固", warrantyKnown: true, specs: { panel: "LED", ports: "HDMI × 3" } },
  { id: "tv-002", brand: "星瀚", model: "XH-65S2", title: "星瀚 65 吋智慧電視", sizeInches: 65, resolution: "4K UHD", appSupport: true, phoneProjection: true, warrantyType: "原廠保固", warrantyKnown: true, specs: { panel: "QLED", ports: "HDMI × 3" } },
  { id: "tv-003", brand: "森映", model: "SY-55K1", title: "森映 55 吋 4K 電視", sizeInches: 55, resolution: "4K UHD", appSupport: true, phoneProjection: true, warrantyType: "原廠保固", warrantyKnown: true, specs: { panel: "LED", ports: "HDMI × 3" } },
  { id: "tv-004", brand: "晴川", model: "QC-65A3", title: "晴川 65 吋家庭劇院電視", sizeInches: 65, resolution: "4K UHD", appSupport: true, phoneProjection: false, warrantyType: "原廠保固", warrantyKnown: true, specs: { panel: "LED", ports: "HDMI × 4" } },
  { id: "tv-005", brand: "光禾", model: "GH-55F2", title: "光禾 55 吋智慧電視", sizeInches: 55, resolution: "Full HD", appSupport: true, phoneProjection: true, warrantyType: "原廠保固", warrantyKnown: true, specs: { panel: "LED", ports: "HDMI × 2" } },
  { id: "tv-006", brand: "嶺峰", model: "LF-75Q8", title: "嶺峰 75 吋 4K 大畫面電視", sizeInches: 75, resolution: "4K UHD", appSupport: true, phoneProjection: true, warrantyType: "原廠保固", warrantyKnown: true, specs: { panel: "QLED", ports: "HDMI × 4" } },
  { id: "tv-007", brand: "映丘", model: "YQ-65M1", title: "映丘 65 吋 4K 智慧顯示器", sizeInches: 65, resolution: "4K UHD", appSupport: true, phoneProjection: true, warrantyType: "保固資訊未確認", warrantyKnown: false, specs: { panel: "LED", ports: "HDMI × 3" } },
  { id: "tv-008", brand: "沐光", model: "MG-65B2", title: "沐光 65 吋 4K 電視", sizeInches: 65, resolution: "4K UHD", appSupport: false, phoneProjection: true, warrantyType: "原廠保固", warrantyKnown: true, specs: { panel: "LED", ports: "HDMI × 2" } },
  { id: "tv-009", brand: "青嶼", model: "QY-55P3", title: "青嶼 55 吋 4K 影音電視", sizeInches: 55, resolution: "4K UHD", appSupport: true, phoneProjection: true, warrantyType: "原廠保固", warrantyKnown: true, specs: { panel: "QLED", ports: "HDMI × 3" } },
  { id: "tv-010", brand: "禾木", model: "HM-65G2", title: "禾木 65 吋 4K 智慧電視", sizeInches: 65, resolution: "4K UHD", appSupport: true, phoneProjection: true, warrantyType: "原廠保固", warrantyKnown: true, specs: { panel: "LED", ports: "HDMI × 3" } }
];

function offer(id, productId, platformId, model, itemPrice, shippingFee, couponAmount, rating, reviewCount, shippingStatus) {
  const platform = platformId === "momo" ? "momo" : "PChome";
  return {
    id, productId, platformId, platform, sourceType: "demo",
    title: model + " 示範刊登",
    sourceUrl: platformId === "momo" ? momoSearch(model) : pchomeSearch(model),
    itemPrice, shippingFee, shippingStatus: shippingStatus || "known",
    couponInfo: couponAmount > 0 ? { amount: couponAmount, label: "示範優惠", confirmed: true } : null,
    rating, reviewCount, availability: "示範有貨",
    lastCheckedAt: new Date(Date.now() - (25 + itemPrice % 170) * 60000).toISOString()
  };
}

export const listings = [
  offer("m-001", "tv-001", "momo", "CY-65Q4", 10900, 0, 300, 4.8, 218, "known"),
  offer("p-001", "tv-001", "pchome", "CY-65Q4", 11290, 0, 150, 4.7, 184, "known"),
  offer("m-002", "tv-002", "momo", "XH-65S2", 12900, 0, 0, 4.7, 136, "known"),
  offer("p-002", "tv-002", "pchome", "XH-65S2", 13400, 120, 400, 4.8, 202, "known"),
  offer("m-003", "tv-003", "momo", "SY-55K1", 7990, 0, 200, 4.6, 98, "known"),
  offer("p-003", "tv-003", "pchome", "SY-55K1", 8190, 0, 0, 4.5, 85, "known"),
  offer("m-004", "tv-004", "momo", "QC-65A3", 11900, 0, 500, 4.9, 311, "known"),
  offer("p-004", "tv-004", "pchome", "QC-65A3", 11500, null, 0, 4.6, 120, "unknown"),
  offer("m-005", "tv-005", "momo", "GH-55F2", 6990, 100, 0, 4.4, 76, "known"),
  offer("p-005", "tv-005", "pchome", "GH-55F2", 7290, 0, 300, 4.5, 91, "known"),
  offer("m-006", "tv-006", "momo", "LF-75Q8", 18800, 0, 800, 4.8, 159, "known"),
  offer("p-006", "tv-006", "pchome", "LF-75Q8", 19200, 200, 0, 4.7, 141, "known"),
  offer("m-007", "tv-007", "momo", "YQ-65M1", 9800, 0, 0, 4.1, 33, "known"),
  offer("p-007", "tv-007", "pchome", "YQ-65M1", 9490, null, 0, 4.2, 41, "unknown"),
  offer("m-008", "tv-008", "momo", "MG-65B2", 7990, 0, 500, 4.0, 58, "known"),
  offer("p-008", "tv-008", "pchome", "MG-65B2", 8290, 0, 0, 4.2, 64, "known"),
  offer("m-009", "tv-009", "momo", "QY-55P3", 9990, 0, 250, 4.8, 183, "known"),
  offer("p-009", "tv-009", "pchome", "QY-55P3", 10390, 0, 300, 4.9, 229, "known"),
  offer("m-010", "tv-010", "momo", "HM-65G2", 13900, 0, 0, 4.6, 72, "known"),
  offer("p-010", "tv-010", "pchome", "HM-65G2", 13490, 80, 0, 4.6, 99, "known")
];

export const categoryCatalog = [{ id: "tv", name: "電視", filterSchema: ["sizeInches", "resolution", "appSupport", "phoneProjection", "warrantyType"] }];

export function getDemoSnapshots(listing) {
  const now = Date.now();
  const price = listing.itemPrice;
  const knownShipping = listing.shippingStatus === "known";
  const coupon = listing.couponInfo && listing.couponInfo.confirmed ? listing.couponInfo.amount : 0;
  const currentTotal = knownShipping ? price + listing.shippingFee - coupon : null;
  const prior = [
    { days: 14, delta: 500 + (price % 400), label: "兩週前" },
    { days: 7, delta: 200 + (price % 250), label: "一週前" },
    { days: 2, delta: 100 + (price % 120), label: "兩天前" }
  ];
  const history = prior.map((point) => ({
    listingId: listing.id,
    itemPrice: price + point.delta,
    shippingFee: listing.shippingFee,
    confirmedTotal: knownShipping ? price + point.delta + listing.shippingFee - coupon : null,
    totalStatus: knownShipping ? "known" : "unknown",
    capturedAt: new Date(now - point.days * 86400000).toISOString(),
    sourceType: "demo"
  }));
  history.push({
    listingId: listing.id, itemPrice: price, shippingFee: listing.shippingFee,
    confirmedTotal: currentTotal, totalStatus: knownShipping ? "known" : "unknown",
    capturedAt: listing.lastCheckedAt, sourceType: "demo"
  });
  return history;
}
