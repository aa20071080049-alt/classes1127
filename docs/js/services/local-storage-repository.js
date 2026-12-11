const STORAGE_KEY = "goodbuy-frontend-demo-v1";

function freshState() {
  return { version: 1, user: null, watchlist: [], notifications: [], couponOverrides: {}, lastCheckedAt: null };
}

export function createLocalRepository(storage = globalThis.localStorage) {
  let state = read();

  function read() {
    try {
      const raw = storage && storage.getItem(STORAGE_KEY);
      if (!raw) return freshState();
      const parsed = JSON.parse(raw);
      return {
        ...freshState(),
        ...parsed,
        watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        couponOverrides: parsed.couponOverrides && typeof parsed.couponOverrides === "object" ? parsed.couponOverrides : {}
      };
    } catch {
      return freshState();
    }
  }

  function persist() {
    try { if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* Use in-memory state if storage is unavailable. */ }
  }

  function copy(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  return {
    getUser() { return copy(state.user); },
    signInDemo(profile = {}) {
      state.user = {
        uid: "demo-google-user",
        displayName: profile.displayName || "示範使用者",
        email: profile.email || "demo@example.test",
        isDemo: true
      };
      persist();
      return copy(state.user);
    },
    signOut() {
      state.user = null;
      persist();
    },
    getWatchlist() { return copy(state.watchlist); },
    saveWatch(watch) {
      if (!state.user) throw new Error("請先登入後再保存追蹤。");
      const index = state.watchlist.findIndex((item) => item.productId === watch.productId);
      if (index >= 0) {
        state.watchlist[index] = { ...state.watchlist[index], ...copy(watch), updatedAt: new Date().toISOString() };
      } else {
        state.watchlist.unshift({
          ...copy(watch),
          id: "watch-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          active: true,
          lastAlertSnapshotIds: []
        });
      }
      persist();
      return copy(state.watchlist.find((item) => item.productId === watch.productId));
    },
    updateWatch(id, patch) {
      if (!state.user) throw new Error("請先登入。");
      const item = state.watchlist.find((watch) => watch.id === id);
      if (!item) return null;
      Object.assign(item, copy(patch), { updatedAt: new Date().toISOString() });
      persist();
      return copy(item);
    },
    removeWatch(id) {
      if (!state.user) throw new Error("請先登入。");
      state.watchlist = state.watchlist.filter((item) => item.id !== id);
      persist();
    },
    getCouponOverrides() { return copy(state.couponOverrides); },
    setCouponOverride(listingId, amount) {
      if (!state.user) throw new Error("請先登入後再保存個人優惠。");
      if (amount == null) delete state.couponOverrides[listingId];
      else state.couponOverrides[listingId] = amount;
      persist();
    },
    getNotifications() { return copy(state.notifications); },
    addNotification(notification) {
      if (!state.user) throw new Error("請先登入。");
      const duplicate = state.notifications.some((item) =>
        item.watchId === notification.watchId && item.snapshotId === notification.snapshotId
      );
      if (duplicate) return null;
      const stored = {
        ...copy(notification),
        id: "notice-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        createdAt: new Date().toISOString(),
        readAt: null
      };
      state.notifications.unshift(stored);
      persist();
      return copy(stored);
    },
    markNotificationRead(id) {
      const item = state.notifications.find((notice) => notice.id === id);
      if (!item) return;
      item.readAt = new Date().toISOString();
      persist();
    },
    markAllNotificationsRead() {
      const now = new Date().toISOString();
      state.notifications.forEach((item) => { if (!item.readAt) item.readAt = now; });
      persist();
    },
    setLastCheckedAt(value = new Date().toISOString()) {
      state.lastCheckedAt = value;
      persist();
      return value;
    },
    getLastCheckedAt() { return state.lastCheckedAt; },
    clearDemoData() {
      state = freshState();
      persist();
    }
  };
}

export const localRepositoryKey = STORAGE_KEY;
