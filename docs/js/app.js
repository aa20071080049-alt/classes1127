import { products, listings, getDemoSnapshots } from "../data/catalog.js";
import { calculateTotal, filterProducts, getOfferSummary, isTargetMet, matchProductUrl, sortProducts } from "./services/pricing-service.js";
import { createLocalRepository } from "./services/local-storage-repository.js";
import { createFirebaseRepository } from "./services/firebase-repository.js";
import { firebaseConfig } from "./firebase-config.js";

function safeStorage() {
  try { return window.localStorage; } catch { return null; }
}

const localRepo = createLocalRepository(safeStorage());
let repo = localRepo;
let firebaseMode = false;
const app = {
  view: "discover",
  query: "",
  sort: "price",
  filters: { sizeInches: "", budget: "15000", requiredApps: true, requiredProjection: true, requiredWarranty: true, prefer4k: true },
  couponOverrides: repo.getCouponOverrides(),
  pendingProductId: null,
  pendingView: null,
  openProductId: null,
  toastTimer: null
};

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
const escapeHtml = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const money = (value) => value == null ? "待確認" : "NT$ " + new Intl.NumberFormat("zh-TW").format(value);
const getProduct = (id) => products.find((product) => product.id === id);
const getListing = (id) => listings.find((listing) => listing.id === id);
const getOverrides = () => Object.assign({}, repo.getCouponOverrides(), app.couponOverrides);

function formatDate(value, includeTime = true) {
  if (!value) return "尚未檢查";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "尚未檢查";
  return new Intl.DateTimeFormat("zh-TW", includeTime ? { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false } : { year: "numeric", month: "numeric", day: "numeric" }).format(date);
}

function toast(message, kind = "success") {
  const node = $("#toast");
  node.textContent = message;
  node.className = "toast is-visible " + (kind === "error" ? "toast-error" : "toast-success");
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => { node.className = "toast"; }, 3200);
}

function renderAccount() {
  const user = repo.getUser();
  $("#accountLabel").textContent = !user ? "訪客" : (user.isDemo ? "示範帳號" : user.displayName);
  $(".avatar", $("#accountButton")).textContent = user ? user.displayName.slice(0, 1) : "訪";
  $("#accountButton").classList.toggle("is-signed-in", Boolean(user));
}

function renderCounts() {
  const user = repo.getUser();
  const watches = user ? repo.getWatchlist().filter((item) => item.active).length : 0;
  const notifications = user ? repo.getNotifications() : [];
  const unread = notifications.filter((item) => !item.readAt).length;
  $("#watchCount").textContent = watches;
  $("#navNotificationCount").textContent = unread;
  $("#notificationCount").textContent = unread;
  $("#notificationCount").hidden = unread === 0;
  $("#notificationsButton").setAttribute("aria-label", unread ? "開啟通知，" + unread + " 則未讀" : "開啟通知");
}

function activeCriteriaLabels() {
  const labels = [];
  if (app.filters.budget) labels.push("預算 " + money(Number(app.filters.budget)) + " 含運");
  if (app.filters.requiredApps) labels.push("影音 App");
  if (app.filters.requiredProjection) labels.push("手機投影");
  if (app.filters.requiredWarranty) labels.push("原廠保固");
  if (app.filters.prefer4k) labels.push("偏好 4K");
  if (app.filters.sizeInches) labels.push(app.filters.sizeInches + " 吋");
  return labels;
}

function renderCriteria() {
  const labels = activeCriteriaLabels();
  $("#criteriaBar").innerHTML = '<div class="criteria-label">目前條件</div>' +
    (labels.length ? labels.map((label, index) => '<span class="criteria-chip ' + (label === "偏好 4K" ? "chip-preference" : "") + '">' + escapeHtml(label) + (index === 0 && label.indexOf("預算") === 0 ? "" : "") + "</span>").join("") : '<span class="criteria-empty">未設定篩選條件</span>') +
    '<button class="text-button" type="button" id="editCriteriaButton">編輯條件</button>';
  $("#editCriteriaButton").addEventListener("click", openFilters);
}

function offerRow(product, listing) {
  const price = calculateTotal(listing, getOverrides()[listing.id]);
  const couponText = price.couponAmount > 0
    ? '<span class="coupon-label">' + (price.couponSource === "manual" ? "你的優惠" : "示範優惠") + " −" + money(price.couponAmount) + "</span>"
    : '<span class="muted">未套用優惠</span>';
  const ship = price.shippingFee == null ? "運費待確認" : (price.shippingFee === 0 ? "免運" : "運費 " + money(price.shippingFee));
  return '<div class="offer-row">' +
    '<div class="seller-block"><span class="platform-mark ' + listing.platformId + '">' + (listing.platformId === "momo" ? "m" : "P") + '</span><span><strong>' + escapeHtml(listing.platform) + '</strong><small>評價 ' + listing.rating.toFixed(1) + " · " + new Intl.NumberFormat("zh-TW").format(listing.reviewCount) + " 則</small><small>檢查 " + formatDate(listing.lastCheckedAt) + "</small></span></div>" +
    '<div class="price-detail"><span>商品 ' + money(listing.itemPrice) + '</span><span>' + ship + "</span>" + couponText + "</div>" +
    '<div class="total-price"><small>' + (price.total == null ? "含運總價" : "可確認含運價") + '</small><strong class="' + (price.total == null ? "price-unknown" : "") + '">' + money(price.total) + "</strong></div>" +
    '<a class="external-link" href="' + escapeHtml(listing.sourceUrl) + '" target="_blank" rel="noopener noreferrer" aria-label="前往 ' + escapeHtml(listing.platform) + " 搜尋 " + escapeHtml(product.model) + '">前往平台<span aria-hidden="true">↗</span></a>' +
    "</div>";
}

function featureState(value) {
  if (value === true) return "yes";
  if (value === false) return "no";
  return "unknown";
}

function renderProductCard(product, index) {
  const summary = getOfferSummary(product, listings, getOverrides());
  const user = repo.getUser();
  const saved = user && repo.getWatchlist().some((item) => item.productId === product.id && item.active);
  const criteriaMet = product.appSupport === true && product.phoneProjection === true && product.warrantyKnown === true && product.warrantyType === "原廠保固";
  const preferenceTag = app.filters.prefer4k && product.resolution === "4K UHD" ? '<span class="tag tag-preference">偏好 4K</span>' : "";
  const matchNote = summary.hasUnknown ? '<span class="tag tag-unknown">含運資訊待確認</span>' : '<span class="tag tag-match">兩平台同款比價</span>';
  const featureText = [
    '<span class="feature ' + featureState(product.appSupport) + '">' + (product.appSupport === true ? "影音 App" : product.appSupport === false ? "無影音 App" : "App 未確認") + "</span>",
    '<span class="feature ' + featureState(product.phoneProjection) + '">' + (product.phoneProjection === true ? "手機投影" : product.phoneProjection === false ? "無手機投影" : "投影未確認") + "</span>",
    '<span class="feature ' + featureState(product.warrantyKnown && product.warrantyType === "原廠保固") + '">' + escapeHtml(product.warrantyType) + "</span>"
  ].join("");
  const offers = summary.offers.map((entry) => offerRow(product, entry.listing)).join("");
  const lowest = summary.best ? summary.best.price.total : null;
  return '<article class="product-card" data-product-id="' + escapeHtml(product.id) + '">' +
    '<div class="product-card-main"><div class="tv-illustration" aria-hidden="true"><div class="tv-screen"><span>' + product.sizeInches + '<small>″</small></span></div><div class="tv-stand"></div></div>' +
    '<div class="product-copy"><div class="tag-row">' + (criteriaMet ? '<span class="tag tag-match">符合必要條件</span>' : '<span class="tag tag-unknown">規格需確認</span>') + matchNote + preferenceTag + '</div>' +
    '<h2><button class="product-title-button" type="button" data-action="details" data-id="' + escapeHtml(product.id) + '">' + escapeHtml(product.title) + "</button></h2>" +
    '<p class="model-line">' + escapeHtml(product.brand) + " · " + escapeHtml(product.model) + " · " + product.sizeInches + " 吋 · " + escapeHtml(product.resolution) + "</p>" +
    '<div class="feature-list">' + featureText + "</div></div>" +
    '<div class="card-action-stack"><button class="icon-button save-button ' + (saved ? "is-saved" : "") + '" type="button" data-action="track" data-id="' + escapeHtml(product.id) + '" aria-label="' + (saved ? "修改追蹤目標" : "追蹤商品") + '" title="' + (saved ? "修改追蹤目標" : "設定目標價") + '">' + (saved ? "◆" : "◇") + '</button><button class="button button-outline button-detail" type="button" data-action="details" data-id="' + escapeHtml(product.id) + '">商品比較</button></div></div>' +
    '<div class="offer-heading"><span>平台刊登與價格</span><span>' + summary.offers.length + ' 筆資料 <i aria-hidden="true">·</i> <span class="source-pill">示範資料</span></span></div>' +
    '<div class="offer-list">' + offers + '</div>' +
    '<div class="product-card-footer"><span><span class="tiny-info">i</span> 含運總價以目前已確認費用計算，未知費用不以零元代替。</span><button class="text-button" type="button" data-action="details" data-id="' + escapeHtml(product.id) + '">查看規格與價格歷史 <span aria-hidden="true">→</span></button></div>' +
    (lowest == null ? '<span class="sr-only">目前沒有可確認含運價格</span>' : "") +
    "</article>";
}

function renderResults() {
  app.query = $("#searchInput").value.trim();
  const criteria = Object.assign({}, app.filters, { query: app.query });
  const filtered = filterProducts(products, listings, criteria, getOverrides());
  const ordered = sortProducts(filtered, listings, app.sort, getOverrides());
  $("#resultCount").textContent = ordered.length;
  $("#sortSelect").value = app.sort;
  $("#resultsGrid").innerHTML = ordered.length
    ? ordered.map(renderProductCard).join("")
    : '<div class="empty-state"><div class="empty-icon">⌕</div><h2>找不到符合條件的電視</h2><p>試著調整預算、尺寸或必要條件，再查看其他結果。</p><button class="button button-primary" type="button" id="emptyEditButton">調整條件</button></div>';
  const emptyEdit = $("#emptyEditButton");
  if (emptyEdit) emptyEdit.addEventListener("click", openFilters);
}

function renderWatchlist() {
  const container = $("#watchlistContent");
  if (!repo.getUser()) {
    container.innerHTML = '<div class="empty-state"><div class="empty-icon">◇</div><h2>登入後保存追蹤商品</h2><p>' + (firebaseMode ? "使用 Google 登入後，追蹤資料會同步至 Cloud Firestore。" : "追蹤資料目前只儲存在這個瀏覽器的示範空間。") + '</p><button class="button button-primary" type="button" data-action="login">' + (firebaseMode ? "使用 Google 登入" : "開始模擬登入") + '</button></div>';
    return;
  }
  const watches = repo.getWatchlist();
  if (!watches.length) {
    container.innerHTML = '<div class="empty-state"><div class="empty-icon">◇</div><h2>還沒有追蹤商品</h2><p>從搜尋結果選擇商品並設定目標含運價。</p><button class="button button-primary" type="button" data-view="discover">搜尋電視</button></div>';
    return;
  }
  container.innerHTML = '<div class="list-heading"><div><strong>' + watches.length + '</strong> 件追蹤商品</div><span>' + (firebaseMode ? "追蹤資料已連接 Cloud Firestore · 商品價格為示範資料" : "目前價格僅使用模擬資料") + '</span></div><div class="watch-list">' +
    watches.map((watch) => {
      const product = getProduct(watch.productId);
      if (!product) return "";
      const matched = watch.listingIds.map(getListing).filter(Boolean).filter((listing) => isTargetMet(listing, watch.targetTotal, getOverrides()[listing.id]));
      const current = getOfferSummary(product, listings, getOverrides()).best;
      const state = !watch.active ? '<span class="status-label status-paused">已暫停</span>' : matched.length ? '<span class="status-label status-met">已達目標</span>' : '<span class="status-label">等待價格條件</span>';
      const toggleLabel = watch.active ? "暫停追蹤" : "恢復追蹤";
      return '<article class="watch-card"><div class="watch-product"><div class="tv-thumbnail">' + product.sizeInches + '"</div><div><div class="tag-row">' + state + '<span class="source-pill">示範資料</span></div><h2>' + escapeHtml(product.title) + '</h2><p>' + escapeHtml(product.model) + " · " + product.sizeInches + " 吋 · " + escapeHtml(product.resolution) + '</p></div></div><div class="watch-prices"><span>目前最低可確認含運價</span><strong>' + (current ? money(current.price.total) : "待確認") + '</strong><small>目標 ' + money(watch.targetTotal) + '</small></div><div class="watch-meta"><span>最近資料時間：' + formatDate(current ? current.listing.lastCheckedAt : null) + '</span><span>建立於 ' + formatDate(watch.createdAt, false) + '</span></div><div class="watch-actions"><button class="button button-outline" type="button" data-action="details" data-id="' + escapeHtml(product.id) + '">查看商品</button><button class="button button-outline" type="button" data-action="edit-watch" data-id="' + escapeHtml(watch.id) + '">修改目標價</button><button class="button button-quiet" type="button" data-action="toggle-watch" data-id="' + escapeHtml(watch.id) + '">' + toggleLabel + '</button><button class="button button-quiet danger-button" type="button" data-action="remove-watch" data-id="' + escapeHtml(watch.id) + '">移除</button></div></article>';
    }).join("") + "</div>";
}

function renderNotifications() {
  const container = $("#notificationsContent");
  if (!repo.getUser()) {
    container.innerHTML = '<div class="empty-state"><div class="empty-icon">♧</div><h2>登入後查看價格提醒</h2><p>本站內通知只根據目前可用的示範價格快照檢查。</p><button class="button button-primary" type="button" data-action="login">' + (firebaseMode ? "使用 Google 登入" : "開始模擬登入") + '</button></div>';
    return;
  }
  const notices = repo.getNotifications();
  if (!notices.length) {
    container.innerHTML = '<div class="empty-state"><div class="empty-icon">♧</div><h2>目前沒有價格提醒</h2><p>建立追蹤目標，並在開啟網站或手動檢查時比對目前價格。</p><button class="button button-primary" type="button" id="noticeRefreshButton">檢查目前價格</button></div>';
    const refresh = $("#noticeRefreshButton");
    if (refresh) refresh.addEventListener("click", () => checkPrices(false));
    return;
  }
  container.innerHTML = '<div class="list-heading"><div><strong>' + notices.length + '</strong> 則站內提醒</div><span>不會在網站關閉時背景更新</span></div><div class="notification-list">' +
    notices.map((notice) => {
      const product = getProduct(notice.productId);
      const listing = getListing(notice.listingId);
      if (!product || !listing) return "";
      return '<article class="notification-card ' + (notice.readAt ? "" : "is-unread") + '"><div class="notification-card-icon">↓</div><div class="notification-main"><div class="tag-row"><span class="source-pill">模擬價格快照</span><span class="notification-date">' + formatDate(notice.createdAt) + "</span></div><h2>" + escapeHtml(product.title) + " 已符合目標價</h2><p>" + escapeHtml(listing.platform) + " 可確認含運價 <strong>" + money(notice.triggeredTotal) + "</strong>，你的目標是 " + money(notice.targetTotal) + '。</p><div class="notification-detail">商品 ' + money(notice.itemPrice) + "　·　運費 " + money(notice.shippingFee) + (notice.couponAmount ? "　·　優惠 −" + money(notice.couponAmount) : "") + '</div><div class="watch-actions"><button class="button button-outline" type="button" data-action="details" data-id="' + escapeHtml(product.id) + '">查看比價</button><a class="text-button" href="' + escapeHtml(listing.sourceUrl) + '" target="_blank" rel="noopener noreferrer">前往平台 ↗</a>' + (notice.readAt ? "" : '<button class="button button-quiet" type="button" data-action="mark-read" data-id="' + escapeHtml(notice.id) + '">標為已讀</button>') + "</div></div></article>";
    }).join("") + "</div>";
}

function renderView() {
  $$(".view").forEach((view) => { view.hidden = view.id !== app.view + "View"; });
  $$(".nav-link").forEach((link) => link.classList.toggle("active", link.dataset.view === app.view));
  if (app.view === "discover") { renderCriteria(); renderResults(); }
  if (app.view === "watchlist") renderWatchlist();
  if (app.view === "notifications") renderNotifications();
  renderCounts();
}

function switchView(view) {
  if (view !== "discover" && !repo.getUser()) {
    app.pendingView = view;
    openLogin();
    return;
  }
  app.view = view;
  renderView();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openModal(markup) {
  $("#modalRoot").innerHTML = markup;
  document.body.classList.add("modal-open");
  const dialog = $(".dialog", $("#modalRoot"));
  if (dialog) dialog.focus();
}

function closeModal() {
  $("#modalRoot").innerHTML = "";
  document.body.classList.remove("modal-open");
}

function openLogin() {
  if (firebaseMode) {
    openModal('<div class="modal-backdrop" data-action="backdrop"><section class="dialog dialog-narrow" role="dialog" aria-modal="true" aria-labelledby="loginTitle" tabindex="-1"><button class="dialog-close" type="button" data-action="close-modal" aria-label="關閉">×</button><div class="login-mark">價</div><p class="eyebrow">Firebase Authentication</p><h2 id="loginTitle">登入後保存你的目標價</h2><p class="dialog-intro">使用 Google 登入，追蹤與站內通知會依你的帳號同步至 Cloud Firestore。商品與價格仍為清楚標示的示範資料。</p><button class="button button-primary button-wide" type="button" data-action="google-login">使用 Google 帳號登入</button><button class="button button-quiet button-wide" type="button" data-action="close-modal">稍後再說</button></section></div>');
    return;
  }
  openModal('<div class="modal-backdrop" data-action="backdrop"><section class="dialog dialog-narrow" role="dialog" aria-modal="true" aria-labelledby="loginTitle" tabindex="-1"><button class="dialog-close" type="button" data-action="close-modal" aria-label="關閉">×</button><div class="login-mark">價</div><p class="eyebrow">個人追蹤示範</p><h2 id="loginTitle">登入後保存你的目標價</h2><p class="dialog-intro">Firebase 尚未啟用，這次登入會使用本機示範身份。</p><div class="mock-auth-note"><span class="mock-auth-symbol">◎</span><span><strong>模擬 Google 登入</strong><small>追蹤與通知只保存在目前瀏覽器</small></span></div><button class="button button-primary button-wide" type="button" data-action="mock-login">開始模擬登入</button><button class="button button-quiet button-wide" type="button" data-action="close-modal">稍後再說</button></section></div>');
}

function openAccount() {
  const user = repo.getUser();
  if (!user) { openLogin(); return; }
  const modeLabel = user.isDemo ? "本機示範身份" : "Firebase Google 帳號";
  const signOutLabel = user.isDemo ? "登出示範帳號" : "登出 Google 帳號";
  const identityNote = user.isDemo ? "此身份不代表已完成 Google 驗證。" : "個人追蹤與提醒依 Google UID 儲存在 Cloud Firestore。";
  openModal('<div class="modal-backdrop" data-action="backdrop"><section class="dialog dialog-narrow" role="dialog" aria-modal="true" aria-labelledby="accountTitle" tabindex="-1"><button class="dialog-close" type="button" data-action="close-modal" aria-label="關閉">×</button><div class="account-large-avatar">' + escapeHtml(user.displayName.slice(0, 1)) + '</div><p class="eyebrow">' + modeLabel + '</p><h2 id="accountTitle">' + escapeHtml(user.displayName) + '</h2><p class="dialog-intro">' + escapeHtml(user.email) + '<br>' + identityNote + '</p><button class="button button-outline button-wide" type="button" data-action="sign-out">' + signOutLabel + '</button></section></div>');
}

function openFilters() {
  const filters = app.filters;
  openModal('<div class="modal-backdrop" data-action="backdrop"><section class="dialog dialog-filters" role="dialog" aria-modal="true" aria-labelledby="filterTitle" tabindex="-1"><div class="dialog-heading"><div><p class="eyebrow">依照你的需求縮小範圍</p><h2 id="filterTitle">電視篩選條件</h2></div><button class="dialog-close" type="button" data-action="close-modal" aria-label="關閉">×</button></div><form id="filterForm"><div class="form-grid"><label class="field-label" for="budgetInput">最高含運預算 <span>NT$</span><input id="budgetInput" type="number" min="0" step="100" value="' + escapeHtml(filters.budget) + '" placeholder="不限制"></label><label class="field-label" for="sizeInput">尺寸<select id="sizeInput"><option value="" ' + (!filters.sizeInches ? "selected" : "") + '>不限尺寸</option><option value="55" ' + (filters.sizeInches === "55" ? "selected" : "") + '>55 吋</option><option value="65" ' + (filters.sizeInches === "65" ? "selected" : "") + '>65 吋</option><option value="75" ' + (filters.sizeInches === "75" ? "selected" : "") + '>75 吋</option></select></label></div><fieldset class="filter-fieldset"><legend>必要條件</legend><label class="check-row"><input id="appsInput" type="checkbox" ' + (filters.requiredApps ? "checked" : "") + '><span><strong>支援影音 App</strong><small>條件資料未知時，不會假設符合。</small></span></label><label class="check-row"><input id="projectionInput" type="checkbox" ' + (filters.requiredProjection ? "checked" : "") + '><span><strong>支援手機投影</strong><small>篩選商品規格中已確認的支援項目。</small></span></label><label class="check-row"><input id="warrantyInput" type="checkbox" ' + (filters.requiredWarranty ? "checked" : "") + '><span><strong>原廠保固</strong><small>未確認的保固資料不視為符合。</small></span></label></fieldset><fieldset class="filter-fieldset"><legend>偏好條件</legend><label class="check-row"><input id="prefer4kInput" type="checkbox" ' + (filters.prefer4k ? "checked" : "") + '><span><strong>偏好 4K</strong><small>標示符合 4K 偏好的商品；價格仍優先排序。</small></span></label></fieldset><div class="dialog-actions"><button class="button button-quiet" type="button" data-action="reset-filters">清除條件</button><button class="button button-primary" type="submit">套用條件</button></div></form></section></div>');
}

function chartSvg(snapshots) {
  const points = snapshots.map((snapshot) => snapshot.confirmedTotal == null ? snapshot.itemPrice : snapshot.confirmedTotal);
  const low = Math.min.apply(null, points);
  const high = Math.max.apply(null, points);
  const range = high - low || 1;
  const coords = points.map((value, index) => {
    const x = 20 + index * (360 / Math.max(1, points.length - 1));
    const y = 84 - ((value - low) / range) * 58;
    return { x, y };
  });
  const path = coords.map((point, index) => (index ? "L" : "M") + point.x + " " + point.y).join(" ");
  return '<svg class="price-chart" viewBox="0 0 400 116" role="img" aria-label="示範價格歷史趨勢">' +
    '<line x1="14" y1="84" x2="388" y2="84" class="chart-grid"></line><line x1="14" y1="55" x2="388" y2="55" class="chart-grid"></line><line x1="14" y1="26" x2="388" y2="26" class="chart-grid"></line>' +
    '<path d="' + path + '" class="chart-path"></path><circle cx="' + coords[coords.length - 1].x + '" cy="' + coords[coords.length - 1].y + '" r="4" class="chart-point"></circle>' +
    '<text x="16" y="108" class="chart-axis">' + formatDate(snapshots[0].capturedAt, false) + '</text><text x="324" y="108" class="chart-axis">' + formatDate(snapshots[snapshots.length - 1].capturedAt, false) + "</text></svg>";
}

function detailOffer(product, listing) {
  const price = calculateTotal(listing, getOverrides()[listing.id]);
  const inputValue = Object.prototype.hasOwnProperty.call(getOverrides(), listing.id) ? getOverrides()[listing.id] : "";
  const couponDescription = price.couponAmount > 0 ? (price.couponSource === "manual" ? "已套用你輸入的優惠" : "示範優惠已計入") : "沒有已確認優惠";
  return '<article class="detail-offer"><div class="detail-offer-heading"><span class="platform-mark ' + listing.platformId + '">' + (listing.platformId === "momo" ? "m" : "P") + '</span><div><strong>' + escapeHtml(listing.platform) + '</strong><small>來源：示範資料 · 資料檢查 ' + formatDate(listing.lastCheckedAt) + '</small></div><span class="rating-badge">★ ' + listing.rating.toFixed(1) + " · " + listing.reviewCount + " 則</span></div>" +
    '<div class="price-breakdown"><div><span>商品價格</span><strong>' + money(listing.itemPrice) + '</strong></div><div><span>運費</span><strong>' + (listing.shippingStatus === "known" ? money(listing.shippingFee) : "待確認") + '</strong></div><div><span>優惠</span><strong class="' + (price.couponAmount ? "text-success" : "") + '">' + (price.couponAmount ? "−" + money(price.couponAmount) : "未套用") + '</strong></div><div class="breakdown-total"><span>可確認含運價</span><strong>' + money(price.total) + '</strong></div></div>' +
    '<p class="coupon-note">' + couponDescription + "。使用個人折價券時請自行確認資格；手動輸入的金額會取代示範優惠金額。</p>" +
    '<form class="coupon-form" data-listing-id="' + escapeHtml(listing.id) + '"><label for="coupon-' + escapeHtml(listing.id) + '">手動輸入我的折價金額</label><div><span>NT$</span><input id="coupon-' + escapeHtml(listing.id) + '" name="coupon" type="number" min="0" max="' + listing.itemPrice + '" step="1" value="' + escapeHtml(inputValue) + '" placeholder="0" aria-label="折價券金額"><button class="button button-small button-outline" type="submit">套用</button>' + (inputValue !== "" ? '<button class="text-button" type="button" data-action="clear-coupon" data-id="' + escapeHtml(listing.id) + '">清除</button>' : "") + '</div></form><a class="button button-outline button-wide external-detail-link" href="' + escapeHtml(listing.sourceUrl) + '" target="_blank" rel="noopener noreferrer">前往 ' + escapeHtml(listing.platform) + " 搜尋此型號 ↗</a></article>";
}

function openDetails(productId) {
  const product = getProduct(productId);
  if (!product) return;
  app.openProductId = productId;
  const summary = getOfferSummary(product, listings, getOverrides());
  const history = summary.offers.length ? getDemoSnapshots(summary.offers[0].listing) : [];
  const specs = [
    ["品牌與型號", product.brand + " " + product.model],
    ["尺寸與解析度", product.sizeInches + " 吋 · " + product.resolution],
    ["影音 App", product.appSupport === true ? "示範規格：支援" : product.appSupport === false ? "示範規格：不支援" : "未確認"],
    ["手機投影", product.phoneProjection === true ? "示範規格：支援" : product.phoneProjection === false ? "示範規格：不支援" : "未確認"],
    ["保固", product.warrantyKnown ? product.warrantyType : "未確認"],
    ["其他規格", Object.values(product.specs).join(" · ")]
  ];
  const markup = [
    '<div class="modal-backdrop" data-action="backdrop"><section class="dialog dialog-product" role="dialog" aria-modal="true" aria-labelledby="detailTitle" tabindex="-1">',
    '<div class="dialog-heading"><div class="product-modal-heading"><div class="tv-thumbnail large">' + product.sizeInches + '"</div><div><p class="eyebrow">商品詳情與同款比較</p><h2 id="detailTitle">' + escapeHtml(product.title) + '</h2><p>' + escapeHtml(product.model) + ' · 所有報價均為示範資料</p></div></div><button class="dialog-close" type="button" data-action="close-modal" aria-label="關閉">×</button></div>',
    '<div class="detail-columns"><div class="detail-main"><section class="detail-section"><div class="section-title"><div><p class="eyebrow">型號與主要規格</p><h3>商品資訊</h3></div><span class="source-pill">示範商品資料</span></div><div class="spec-grid">',
    specs.map((item) => '<div class="spec-item"><span>' + escapeHtml(item[0]) + '</span><strong>' + escapeHtml(item[1]) + '</strong></div>').join(""),
    '</div></section><section class="detail-section"><div class="section-title"><div><p class="eyebrow">同一型號的跨平台報價</p><h3>價格比較</h3></div><span>含運資訊未知時不計為最低價</span></div><div class="detail-offer-list">',
    summary.offers.map((entry) => detailOffer(product, entry.listing)).join(""),
    '</div></section></div><aside class="detail-aside"><section class="detail-section history-panel"><div class="section-title"><div><p class="eyebrow">可用價格快照</p><h3>價格歷史</h3></div><span class="source-pill">示範</span></div><div class="history-value">' + money(summary.best ? summary.best.price.total : null) + '</div><p>資料中的價格快照僅供操作展示，非每日自動更新。</p>',
    chartSvg(history),
    '<div class="history-points"><span>商品型號價格</span><strong>' + history.length + ' 筆紀錄</strong></div></section><section class="target-panel"><div class="target-icon">◇</div><h3>追蹤目標含運價</h3><p>達標提醒只會在開啟網站或手動檢查時顯示。</p><button class="button button-primary button-wide" type="button" data-action="track" data-id="' + escapeHtml(product.id) + '">設定目標價</button></section></aside></div>',
    '<p class="modal-footnote">價格、評分、規格及歷史均為示範資料。前往平台將搜尋型號；請自行核對實際商品、優惠、運費與保固。好價不驗證商品真偽。</p></section></div>'
  ].join("");
  openModal(markup);
}

function openTargetDialog(productId, watchId = null) {
  const product = getProduct(productId);
  if (!product) return;
  const currentWatch = watchId ? repo.getWatchlist().find((watch) => watch.id === watchId) : repo.getWatchlist().find((watch) => watch.productId === productId);
  const defaultTarget = currentWatch ? currentWatch.targetTotal : (getOfferSummary(product, listings, getOverrides()).best || {}).price?.total || "";
  const ids = listings.filter((listing) => listing.productId === productId).map((listing) => listing.id);
  openModal('<div class="modal-backdrop" data-action="backdrop"><section class="dialog dialog-narrow" role="dialog" aria-modal="true" aria-labelledby="targetTitle" tabindex="-1"><button class="dialog-close" type="button" data-action="close-modal" aria-label="關閉">×</button><div class="target-icon">◇</div><p class="eyebrow">目標以可確認含運價判斷</p><h2 id="targetTitle">' + (currentWatch ? "修改追蹤目標" : "設定追蹤目標") + '</h2><p class="dialog-intro">' + escapeHtml(product.title) + '<br>資料來源為模擬商品目錄。</p><form id="targetForm" data-product-id="' + escapeHtml(productId) + '" data-watch-id="' + escapeHtml(watchId || (currentWatch ? currentWatch.id : "")) + '" data-listing-ids="' + ids.join(",") + '"><label class="field-label" for="targetInput">目標含運價 <span>NT$</span><input id="targetInput" name="target" type="number" min="1" step="1" required value="' + escapeHtml(defaultTarget) + '" placeholder="例如 10000"></label><p class="field-hint">價格達標檢查僅在你開啟網站或手動檢查時執行。</p><div class="dialog-actions"><button class="button button-quiet" type="button" data-action="close-modal">取消</button><button class="button button-primary" type="submit">儲存追蹤</button></div></form></section></div>');
}

function openPasteUrl() {
  openModal('<div class="modal-backdrop" data-action="backdrop"><section class="dialog dialog-narrow" role="dialog" aria-modal="true" aria-labelledby="pasteTitle" tabindex="-1"><button class="dialog-close" type="button" data-action="close-modal" aria-label="關閉">×</button><div class="target-icon">↗</div><p class="eyebrow">momo / PChome</p><h2 id="pasteTitle">貼上商品網址</h2><p class="dialog-intro">支援這兩個平台的網址。前端只比對本機示範商品目錄，不會擷取平台資料。</p><form id="pasteForm"><label class="field-label" for="productUrlInput">商品網址<input id="productUrlInput" name="url" type="url" required placeholder="https://…"></label><p id="urlError" class="field-error" hidden></p><div class="dialog-actions"><button class="button button-quiet" type="button" data-action="close-modal">取消</button><button class="button button-primary" type="submit">比對目錄</button></div></form></section></div>');
}

function attemptTrack(productId) {
  if (!repo.getUser()) {
    app.pendingProductId = productId;
    closeModal();
    openLogin();
    return;
  }
  openTargetDialog(productId);
}

async function checkPrices(silent) {
  const now = repo.setLastCheckedAt();
  const user = repo.getUser();
  $("#lastCheckedLabel").textContent = "檢查 " + formatDate(now) + " · 使用目前示範價格";
  if (!user) {
    toast("已檢查目前示範資料；登入後可檢查個人追蹤目標。");
    return;
  }
  let created = 0;
  const watches = repo.getWatchlist().filter((watch) => watch.active);
  for (const watch of watches) {
    for (const listingId of (watch.listingIds || [])) {
      const listing = getListing(listingId);
      if (!listing || !isTargetMet(listing, watch.targetTotal, getOverrides()[listing.id])) continue;
      const price = calculateTotal(listing, getOverrides()[listing.id]);
      const notice = await repo.addNotification({
        watchId: watch.id, productId: watch.productId, listingId: listing.id,
        snapshotId: "demo-current-" + listing.id, targetTotal: watch.targetTotal,
        triggeredTotal: price.total, itemPrice: price.itemPrice, shippingFee: price.shippingFee,
        couponAmount: price.couponAmount, sourceType: "demo"
      });
      if (notice) created += 1;
    }
  }
  renderCounts();
  if (app.view === "notifications") renderNotifications();
  if (app.view === "watchlist") renderWatchlist();
  if (!silent) toast(created ? "檢查完成，新增 " + created + " 則站內價格提醒。" : "已檢查目前示範價格，沒有新增達標提醒。");
}

function finishSignIn(message) {
  renderAccount();
  closeModal();
  const pendingProductId = app.pendingProductId;
  const pendingView = app.pendingView;
  app.pendingProductId = null;
  app.pendingView = null;
  if (pendingProductId) openTargetDialog(pendingProductId);
  else if (pendingView) switchView(pendingView);
  else renderView();
  void checkPrices(true);
  toast(message);
}

function signInDemo() {
  repo.signInDemo();
  finishSignIn("已建立本機示範身份；目前未連接 Firebase。");
}

function applyFilters(form) {
  const budget = $("#budgetInput", form).value.trim();
  app.filters = {
    budget: budget ? String(Math.max(0, Number(budget))) : "",
    sizeInches: $("#sizeInput", form).value,
    requiredApps: $("#appsInput", form).checked,
    requiredProjection: $("#projectionInput", form).checked,
    requiredWarranty: $("#warrantyInput", form).checked,
    prefer4k: $("#prefer4kInput", form).checked
  };
  closeModal();
  renderView();
}

async function handleModalClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  const id = button.dataset.id;
  if (action === "close-modal" || (action === "backdrop" && event.target === button)) closeModal();
  else if (action === "login") openLogin();
  else if (action === "mock-login") signInDemo();
  else if (action === "google-login") {
    try {
      await repo.signInGoogle();
      finishSignIn("Google 登入成功；個人追蹤與提醒已連接 Cloud Firestore。商品價格仍為示範資料。");
    } catch (error) {
      const message = error && error.code === "auth/popup-closed-by-user"
        ? "登入視窗已關閉，尚未登入。"
        : "Google 登入失敗：" + (error && error.message ? error.message : "請稍後再試。");
      toast(message, "error");
    }
  }
  else if (action === "sign-out") {
    await repo.signOut();
    app.pendingProductId = null;
    app.pendingView = null;
    app.view = "discover";
    closeModal();
    renderAccount();
    renderView();
    toast(firebaseMode ? "已登出 Google 帳號。" : "已登出示範帳號。追蹤資料仍留在本機示範儲存區。");
  } else if (action === "details") { closeModal(); openDetails(id); }
  else if (action === "track") attemptTrack(id);
  else if (action === "edit-watch") {
    const watch = repo.getWatchlist().find((item) => item.id === id);
    if (watch) openTargetDialog(watch.productId, watch.id);
  } else if (action === "remove-watch") {
    await repo.removeWatch(id);
    renderView();
    toast("已從追蹤清單移除。");
  } else if (action === "toggle-watch") {
    const watch = repo.getWatchlist().find((item) => item.id === id);
    if (watch) {
      await repo.updateWatch(id, { active: !watch.active });
      renderView();
      toast(watch.active ? "追蹤已暫停，不會檢查這個目標價。" : "追蹤已恢復。");
    }
  } else if (action === "mark-read") {
    await repo.markNotificationRead(id);
    renderView();
  } else if (action === "clear-coupon") {
    app.couponOverrides[id] = null;
    if (repo.getUser()) repo.setCouponOverride(id, null);
    openDetails(app.openProductId);
    renderResults();
    toast("已清除這筆手動優惠。");
  } else if (action === "reset-filters") {
    app.filters = { sizeInches: "", budget: "", requiredApps: false, requiredProjection: false, requiredWarranty: false, prefer4k: false };
    openFilters();
  }
}

$("#searchForm").addEventListener("submit", (event) => {
  event.preventDefault();
  app.query = $("#searchInput").value.trim();
  switchView("discover");
});
$("#searchInput").addEventListener("input", () => {
  if (app.view === "discover") renderResults();
});
$("#sortSelect").addEventListener("change", (event) => { app.sort = event.target.value; renderResults(); });
$("#openFiltersButton").addEventListener("click", openFilters);
$("#pasteUrlButton").addEventListener("click", openPasteUrl);
$("#notificationsButton").addEventListener("click", () => switchView("notifications"));
$("#accountButton").addEventListener("click", openAccount);
$("#refreshButton").addEventListener("click", () => checkPrices(false));
$("#markAllReadButton").addEventListener("click", async () => {
  if (!repo.getUser()) { openLogin(); return; }
  await repo.markAllNotificationsRead();
  renderView();
  toast("所有提醒已標為已讀。");
});
document.addEventListener("click", (event) => {
  const viewButton = event.target.closest("[data-view]");
  if (viewButton) {
    switchView(viewButton.dataset.view);
    return;
  }
  const actionButton = event.target.closest("[data-action]");
  if (actionButton) void handleModalClick(event).catch((error) => toast(error.message || "操作失敗，請稍後再試。", "error"));
});
$("#modalRoot").addEventListener("submit", async (event) => {
  const form = event.target;
  if (form.id === "filterForm") { event.preventDefault(); applyFilters(form); }
  if (form.id === "targetForm") {
    event.preventDefault();
    if (!repo.getUser()) { app.pendingProductId = form.dataset.productId; openLogin(); return; }
    const target = Number($("#targetInput", form).value);
    if (!Number.isFinite(target) || target <= 0) { toast("請輸入大於 0 的目標含運價。", "error"); return; }
    const productId = form.dataset.productId;
    const listingIds = form.dataset.listingIds.split(",").filter(Boolean);
    const watchId = form.dataset.watchId;
    const existingWatch = repo.getWatchlist().find((watch) => watch.productId === productId);
    try {
      await repo.saveWatch({ id: watchId || undefined, productId, listingIds, targetTotal: target, active: existingWatch ? existingWatch.active : true });
    } catch (error) {
      toast(error.message || "追蹤儲存失敗，請稍後再試。", "error");
      return;
    }
    closeModal();
    await checkPrices(true);
    renderView();
    toast("已保存目標含運價；系統已檢查目前可用的示範快照。");
  }
  if (form.id === "pasteForm") {
    event.preventDefault();
    const result = matchProductUrl($("#productUrlInput", form).value, listings);
    const error = $("#urlError", form);
    if (result.status === "matched") {
      const product = products.find((item) => item.id === result.listing.productId);
      closeModal();
      if (product) openDetails(product.id);
    } else if (result.status === "search") {
      closeModal();
      $("#searchInput").value = result.query;
      app.query = result.query;
      switchView("discover");
      toast("網址中的型號已用於搜尋本機示範目錄。");
    } else {
      error.hidden = false;
      error.textContent = result.status === "unsupported"
        ? "目前只支援 momo 與 PChome 網址。"
        : result.status === "invalid" ? "請輸入有效的完整網址。" : "網址格式可辨識，但示範目錄沒有可對應的商品。";
      $("#productUrlInput", form).setAttribute("aria-invalid", "true");
    }
  }
  if (form.classList.contains("coupon-form")) {
    event.preventDefault();
    const listingId = form.dataset.listingId;
    const listing = getListing(listingId);
    const input = $('input[name="coupon"]', form);
    const amount = Number(input.value);
    if (!Number.isFinite(amount) || amount < 0 || amount > listing.itemPrice) {
      toast("優惠金額需介於 0 與商品價格之間。", "error");
      input.setAttribute("aria-invalid", "true");
      return;
    }
    app.couponOverrides[listingId] = amount;
    if (repo.getUser()) repo.setCouponOverride(listingId, amount);
    openDetails(app.openProductId);
    renderResults();
    toast("已在本機套用手動折價金額。");
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && $("#modalRoot").innerHTML) closeModal();
  if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === "k") {
    event.preventDefault();
    $("#searchInput").focus();
  }
});

async function initializeApplication() {
  if (firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId) {
    try {
      repo = await createFirebaseRepository(firebaseConfig, () => {
        if (!app.initialized) return;
        app.couponOverrides = repo.getCouponOverrides();
        renderAccount();
        renderView();
      }, (error) => {
        if (app.initialized) toast("Firebase 連線錯誤：" + (error.message || "請確認網路及 Firestore 設定。"), "error");
      });
      firebaseMode = true;
      await repo.ready;
      app.couponOverrides = repo.getCouponOverrides();
      $("#connectionLabel").textContent = "Firebase 已連線";
      $("#dataSourceLabel").textContent = "Google 登入與 Cloud Firestore 已啟用；商品與價格仍為示範資料";
    } catch (error) {
      repo = localRepo;
      firebaseMode = false;
      $("#connectionLabel").textContent = "Firebase 連線失敗";
      $("#dataSourceLabel").textContent = "目前使用本機示範登入與儲存";
      toast("Firebase 初始化失敗：" + (error.message || "請稍後再試。"), "error");
    }
  } else {
    $("#connectionLabel").textContent = "本機示範模式";
    $("#dataSourceLabel").textContent = "尚未設定 Firebase；商品與價格為示範資料";
  }
  app.initialized = true;
  renderAccount();
  renderView();
  if (repo.getUser()) await checkPrices(true);
}

void initializeApplication();
