const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/12.6.0/";
const LAST_CHECKED_KEY = "goodbuy-firebase-last-checked";

function serializeData(data) {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => {
    if (value && typeof value.toDate === "function") return [key, value.toDate().toISOString()];
    return [key, value];
  }));
}

function safeStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

export async function createFirebaseRepository(config, onChange = () => {}, onError = () => {}) {
  const [appSdk, authSdk, firestoreSdk] = await Promise.all([
    import(FIREBASE_SDK + "firebase-app.js"),
    import(FIREBASE_SDK + "firebase-auth.js"),
    import(FIREBASE_SDK + "firebase-firestore.js")
  ]);
  const app = appSdk.initializeApp(config);
  const auth = authSdk.getAuth(app);
  const db = firestoreSdk.getFirestore(app);
  const storage = safeStorage();
  const state = { user: null, watchlist: [], notifications: [], couponOverrides: {}, lastCheckedAt: null };
  let watchlistUnsubscribe = null;
  let notificationsUnsubscribe = null;
  let authVersion = 0;
  const authStateWaiters = [];
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });

  const copy = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
  const userCollection = (uid, name) => firestoreSdk.collection(db, "users", uid, name);
  const userDocument = (uid) => firestoreSdk.doc(db, "users", uid);
  const couponKey = (uid) => "goodbuy-coupon-overrides:" + uid;

  function clearListeners() {
    if (watchlistUnsubscribe) watchlistUnsubscribe();
    if (notificationsUnsubscribe) notificationsUnsubscribe();
    watchlistUnsubscribe = null;
    notificationsUnsubscribe = null;
  }

  function notifyChanged() {
    onChange();
  }

  function loadCoupons(uid) {
    try {
      const stored = storage && storage.getItem(couponKey(uid));
      state.couponOverrides = stored ? JSON.parse(stored) : {};
    } catch {
      state.couponOverrides = {};
    }
  }

  function startUserListeners(uid) {
    watchlistUnsubscribe = firestoreSdk.onSnapshot(userCollection(uid, "watchlist"), (snapshot) => {
      state.watchlist = snapshot.docs.map((item) => ({ id: item.id, ...serializeData(item.data()) }));
      notifyChanged();
    }, onError);
    notificationsUnsubscribe = firestoreSdk.onSnapshot(userCollection(uid, "notifications"), (snapshot) => {
      state.notifications = snapshot.docs.map((item) => ({ id: item.id, ...serializeData(item.data()) }))
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      notifyChanged();
    }, onError);
  }

  function resolveAuthStateWaiters(uid) {
    for (let index = authStateWaiters.length - 1; index >= 0; index -= 1) {
      if (authVersion >= authStateWaiters[index].version && (!uid || authStateWaiters[index].uid === uid)) {
        authStateWaiters[index].resolve();
        authStateWaiters.splice(index, 1);
      }
    }
  }

  authSdk.onAuthStateChanged(auth, async (firebaseUser) => {
    clearListeners();
    state.user = firebaseUser ? {
      uid: firebaseUser.uid,
      displayName: firebaseUser.displayName || firebaseUser.email || "Google 使用者",
      email: firebaseUser.email || "",
      photoURL: firebaseUser.photoURL || null,
      isDemo: false
    } : null;
    state.watchlist = [];
    state.notifications = [];
    state.couponOverrides = {};
    if (firebaseUser) {
      try {
        const profileRef = userDocument(firebaseUser.uid);
        const existingProfile = await firestoreSdk.getDoc(profileRef);
        await firestoreSdk.setDoc(profileRef, {
          displayName: state.user.displayName,
          email: state.user.email,
          createdAt: existingProfile.exists() && existingProfile.data().createdAt
            ? existingProfile.data().createdAt
            : firestoreSdk.serverTimestamp(),
          updatedAt: firestoreSdk.serverTimestamp()
        }, { merge: true });
        loadCoupons(firebaseUser.uid);
        startUserListeners(firebaseUser.uid);
      } catch (error) {
        onError(error);
      }
    }
    authVersion += 1;
    resolveAuthStateWaiters(firebaseUser ? firebaseUser.uid : null);
    resolveReady();
    notifyChanged();
  });

  function requireUser() {
    if (!state.user) throw new Error("請先使用 Google 登入。");
    return state.user;
  }

  return {
    ready,
    getUser() { return copy(state.user); },
    onChange(callback) { onChange = callback; },
    signInGoogle() {
      const provider = new authSdk.GoogleAuthProvider();
      const version = authVersion;
      return authSdk.signInWithPopup(auth, provider).then(async (credential) => {
        if (authVersion <= version || !state.user || state.user.uid !== credential.user.uid) {
          await new Promise((resolve) => authStateWaiters.push({ uid: credential.user.uid, version: version + 1, resolve }));
        }
        return credential;
      });
    },
    async signOut() {
      const version = authVersion;
      await authSdk.signOut(auth);
      if (state.user || authVersion <= version) {
        await new Promise((resolve) => authStateWaiters.push({ uid: null, version: version + 1, resolve }));
      }
    },
    getWatchlist() { return copy(state.watchlist); },
    async saveWatch(watch) {
      const user = requireUser();
      const id = watch.productId;
      const existing = state.watchlist.find((item) => item.id === id || item.productId === watch.productId);
      const payload = {
        productId: watch.productId,
        listingIds: watch.listingIds,
        targetTotal: watch.targetTotal,
        active: watch.active !== false,
        createdAt: existing && existing.createdAt ? firestoreSdk.Timestamp.fromDate(new Date(existing.createdAt)) : firestoreSdk.serverTimestamp(),
        updatedAt: firestoreSdk.serverTimestamp()
      };
      if (existing && existing.lastAlertSnapshotId) payload.lastAlertSnapshotId = existing.lastAlertSnapshotId;
      await firestoreSdk.setDoc(firestoreSdk.doc(db, "users", user.uid, "watchlist", id), payload, { merge: true });
      return { ...watch, id, ...payload };
    },
    async updateWatch(id, patch) {
      const user = requireUser();
      const safePatch = {};
      if (typeof patch.active === "boolean") safePatch.active = patch.active;
      if (Number.isInteger(patch.targetTotal) && patch.targetTotal > 0) safePatch.targetTotal = patch.targetTotal;
      safePatch.updatedAt = firestoreSdk.serverTimestamp();
      await firestoreSdk.updateDoc(firestoreSdk.doc(db, "users", user.uid, "watchlist", id), safePatch);
    },
    async removeWatch(id) {
      const user = requireUser();
      await firestoreSdk.deleteDoc(firestoreSdk.doc(db, "users", user.uid, "watchlist", id));
    },
    getCouponOverrides() { return copy(state.couponOverrides); },
    setCouponOverride(listingId, amount) {
      const user = requireUser();
      if (amount == null) delete state.couponOverrides[listingId];
      else state.couponOverrides[listingId] = amount;
      try { if (storage) storage.setItem(couponKey(user.uid), JSON.stringify(state.couponOverrides)); } catch { /* Keep the current session value. */ }
    },
    getNotifications() { return copy(state.notifications); },
    async addNotification(notification) {
      const user = requireUser();
      const id = notification.watchId + "__" + notification.snapshotId;
      const reference = firestoreSdk.doc(db, "users", user.uid, "notifications", id);
      const created = await firestoreSdk.runTransaction(db, async (transaction) => {
        const existing = await transaction.get(reference);
        if (existing.exists()) return false;
        transaction.set(reference, {
          watchId: notification.watchId,
          productId: notification.productId,
          listingId: notification.listingId,
          snapshotId: notification.snapshotId,
          targetTotal: notification.targetTotal,
          triggeredTotal: notification.triggeredTotal,
          itemPrice: notification.itemPrice,
          shippingFee: notification.shippingFee,
          couponAmount: notification.couponAmount || 0,
          sourceType: notification.sourceType || "demo",
          createdAt: firestoreSdk.serverTimestamp(),
          readAt: null
        });
        return true;
      });
      return created ? { ...notification, id, createdAt: new Date().toISOString(), readAt: null } : null;
    },
    async markNotificationRead(id) {
      const user = requireUser();
      await firestoreSdk.updateDoc(firestoreSdk.doc(db, "users", user.uid, "notifications", id), { readAt: firestoreSdk.serverTimestamp() });
    },
    async markAllNotificationsRead() {
      const user = requireUser();
      const unread = state.notifications.filter((notice) => !notice.readAt);
      await Promise.all(unread.map((notice) => firestoreSdk.updateDoc(
        firestoreSdk.doc(db, "users", user.uid, "notifications", notice.id),
        { readAt: firestoreSdk.serverTimestamp() }
      )));
    },
    setLastCheckedAt(value = new Date().toISOString()) {
      state.lastCheckedAt = value;
      try { if (storage) storage.setItem(LAST_CHECKED_KEY, value); } catch { /* Keep the in-memory timestamp. */ }
      return value;
    },
    getLastCheckedAt() {
      if (state.lastCheckedAt) return state.lastCheckedAt;
      try { state.lastCheckedAt = storage && storage.getItem(LAST_CHECKED_KEY); } catch { state.lastCheckedAt = null; }
      return state.lastCheckedAt;
    }
  };
}
