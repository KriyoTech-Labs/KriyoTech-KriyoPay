try {
  self["workbox:core:6.5.4"] && _();
} catch (t) {}
const t = (t, ...e) => {
  let s = t;
  return (e.length > 0 && (s += ` :: ${JSON.stringify(e)}`), s);
};
class e extends Error {
  constructor(e, s) {
    (super(t(e, s)), (this.name = e), (this.details = s));
  }
}
try {
  self["workbox:routing:6.5.4"] && _();
} catch (t) {}
const s = (t) => (t && "object" == typeof t ? t : { handle: t });
class n {
  constructor(t, e, n = "GET") {
    ((this.handler = s(e)), (this.match = t), (this.method = n));
  }
  setCatchHandler(t) {
    this.catchHandler = s(t);
  }
}
class r extends n {
  constructor(t, e, s) {
    super(
      ({ url: e }) => {
        const s = t.exec(e.href);
        if (s && (e.origin === location.origin || 0 === s.index))
          return s.slice(1);
      },
      e,
      s,
    );
  }
}
class i {
  constructor() {
    ((this.t = new Map()), (this.i = new Map()));
  }
  get routes() {
    return this.t;
  }
  addFetchListener() {
    self.addEventListener("fetch", (t) => {
      const { request: e } = t,
        s = this.handleRequest({ request: e, event: t });
      s && t.respondWith(s);
    });
  }
  addCacheListener() {
    self.addEventListener("message", (t) => {
      if (t.data && "CACHE_URLS" === t.data.type) {
        const { payload: e } = t.data,
          s = Promise.all(
            e.urlsToCache.map((e) => {
              "string" == typeof e && (e = [e]);
              const s = new Request(...e);
              return this.handleRequest({ request: s, event: t });
            }),
          );
        (t.waitUntil(s),
          t.ports && t.ports[0] && s.then(() => t.ports[0].postMessage(!0)));
      }
    });
  }
  handleRequest({ request: t, event: e }) {
    const s = new URL(t.url, location.href);
    if (!s.protocol.startsWith("http")) return;
    const n = s.origin === location.origin,
      { params: r, route: i } = this.findMatchingRoute({
        event: e,
        request: t,
        sameOrigin: n,
        url: s,
      });
    let a = i && i.handler;
    const o = t.method;
    if ((!a && this.i.has(o) && (a = this.i.get(o)), !a)) return;
    let c;
    try {
      c = a.handle({ url: s, request: t, event: e, params: r });
    } catch (t) {
      c = Promise.reject(t);
    }
    const h = i && i.catchHandler;
    return (
      c instanceof Promise &&
        (this.o || h) &&
        (c = c.catch(async (n) => {
          if (h)
            try {
              return await h.handle({
                url: s,
                request: t,
                event: e,
                params: r,
              });
            } catch (t) {
              t instanceof Error && (n = t);
            }
          if (this.o) return this.o.handle({ url: s, request: t, event: e });
          throw n;
        })),
      c
    );
  }
  findMatchingRoute({ url: t, sameOrigin: e, request: s, event: n }) {
    const r = this.t.get(s.method) || [];
    for (const i of r) {
      let r;
      const a = i.match({ url: t, sameOrigin: e, request: s, event: n });
      if (a)
        return (
          (r = a),
          ((Array.isArray(r) && 0 === r.length) ||
            (a.constructor === Object && 0 === Object.keys(a).length) ||
            "boolean" == typeof a) &&
            (r = void 0),
          { route: i, params: r }
        );
    }
    return {};
  }
  setDefaultHandler(t, e = "GET") {
    this.i.set(e, s(t));
  }
  setCatchHandler(t) {
    this.o = s(t);
  }
  registerRoute(t) {
    (this.t.has(t.method) || this.t.set(t.method, []),
      this.t.get(t.method).push(t));
  }
  unregisterRoute(t) {
    if (!this.t.has(t.method))
      throw new e("unregister-route-but-not-found-with-method", {
        method: t.method,
      });
    const s = this.t.get(t.method).indexOf(t);
    if (!(s > -1)) throw new e("unregister-route-route-not-registered");
    this.t.get(t.method).splice(s, 1);
  }
}
let a;
const o = () => (
  a || ((a = new i()), a.addFetchListener(), a.addCacheListener()),
  a
);
function c(t, s, i) {
  let a;
  if ("string" == typeof t) {
    const e = new URL(t, location.href);
    a = new n(({ url: t }) => t.href === e.href, s, i);
  } else if (t instanceof RegExp) a = new r(t, s, i);
  else if ("function" == typeof t) a = new n(t, s, i);
  else {
    if (!(t instanceof n))
      throw new e("unsupported-route-type", {
        moduleName: "workbox-routing",
        funcName: "registerRoute",
        paramName: "capture",
      });
    a = t;
  }
  return (o().registerRoute(a), a);
}
try {
  self["workbox:cacheable-response:6.5.4"] && _();
} catch (t) {}
class h {
  constructor(t = {}) {
    ((this.h = t.statuses), (this.u = t.headers));
  }
  isResponseCacheable(t) {
    let e = !0;
    return (
      this.h && (e = this.h.includes(t.status)),
      this.u &&
        e &&
        (e = Object.keys(this.u).some((e) => t.headers.get(e) === this.u[e])),
      e
    );
  }
}
const u = {
    googleAnalytics: "googleAnalytics",
    precache: "precache-v2",
    prefix: "workbox",
    runtime: "runtime",
    suffix: "undefined" != typeof registration ? registration.scope : "",
  },
  l = (t) => [u.prefix, t, u.suffix].filter((t) => t && t.length > 0).join("-"),
  f = (t) => t || l(u.runtime);
function w(t, e) {
  const s = new URL(t);
  for (const t of e) s.searchParams.delete(t);
  return s.href;
}
class p {
  constructor() {
    this.promise = new Promise((t, e) => {
      ((this.resolve = t), (this.reject = e));
    });
  }
}
const d = new Set();
function m(t) {
  return new Promise((e) => setTimeout(e, t));
}
try {
  self["workbox:strategies:6.5.4"] && _();
} catch (t) {}
function g(t) {
  return "string" == typeof t ? new Request(t) : t;
}
class y {
  constructor(t, e) {
    ((this.l = {}),
      Object.assign(this, e),
      (this.event = e.event),
      (this.p = t),
      (this.m = new p()),
      (this.v = []),
      (this.D = [...t.plugins]),
      (this.q = new Map()));
    for (const t of this.D) this.q.set(t, {});
    this.event.waitUntil(this.m.promise);
  }
  async fetch(t) {
    const { event: s } = this;
    let n = g(t);
    if ("navigate" === n.mode && s instanceof FetchEvent && s.preloadResponse) {
      const t = await s.preloadResponse;
      if (t) return t;
    }
    const r = this.hasCallback("fetchDidFail") ? n.clone() : null;
    try {
      for (const t of this.iterateCallbacks("requestWillFetch"))
        n = await t({ request: n.clone(), event: s });
    } catch (t) {
      if (t instanceof Error)
        throw new e("plugin-error-request-will-fetch", {
          thrownErrorMessage: t.message,
        });
    }
    const i = n.clone();
    try {
      let t;
      t = await fetch(n, "navigate" === n.mode ? void 0 : this.p.fetchOptions);
      for (const e of this.iterateCallbacks("fetchDidSucceed"))
        t = await e({ event: s, request: i, response: t });
      return t;
    } catch (t) {
      throw (
        r &&
          (await this.runCallbacks("fetchDidFail", {
            error: t,
            event: s,
            originalRequest: r.clone(),
            request: i.clone(),
          })),
        t
      );
    }
  }
  async fetchAndCachePut(t) {
    const e = await this.fetch(t),
      s = e.clone();
    return (this.waitUntil(this.cachePut(t, s)), e);
  }
  async cacheMatch(t) {
    const e = g(t);
    let s;
    const { cacheName: n, matchOptions: r } = this.p,
      i = await this.getCacheKey(e, "read"),
      a = Object.assign(Object.assign({}, r), { cacheName: n });
    s = await caches.match(i, a);
    for (const t of this.iterateCallbacks("cachedResponseWillBeUsed"))
      s =
        (await t({
          cacheName: n,
          matchOptions: r,
          cachedResponse: s,
          request: i,
          event: this.event,
        })) || void 0;
    return s;
  }
  async cachePut(t, s) {
    const n = g(t);
    await m(0);
    const r = await this.getCacheKey(n, "write");
    if (!s)
      throw new e("cache-put-with-no-response", {
        url:
          ((i = r.url),
          new URL(String(i), location.href).href.replace(
            new RegExp(`^${location.origin}`),
            "",
          )),
      });
    var i;
    const a = await this.R(s);
    if (!a) return !1;
    const { cacheName: o, matchOptions: c } = this.p,
      h = await self.caches.open(o),
      u = this.hasCallback("cacheDidUpdate"),
      l = u
        ? await (async function (t, e, s, n) {
            const r = w(e.url, s);
            if (e.url === r) return t.match(e, n);
            const i = Object.assign(Object.assign({}, n), { ignoreSearch: !0 }),
              a = await t.keys(e, i);
            for (const e of a) if (r === w(e.url, s)) return t.match(e, n);
          })(h, r.clone(), ["__WB_REVISION__"], c)
        : null;
    try {
      await h.put(r, u ? a.clone() : a);
    } catch (t) {
      if (t instanceof Error)
        throw (
          "QuotaExceededError" === t.name &&
            (await (async function () {
              for (const t of d) await t();
            })()),
          t
        );
    }
    for (const t of this.iterateCallbacks("cacheDidUpdate"))
      await t({
        cacheName: o,
        oldResponse: l,
        newResponse: a.clone(),
        request: r,
        event: this.event,
      });
    return !0;
  }
  async getCacheKey(t, e) {
    const s = `${t.url} | ${e}`;
    if (!this.l[s]) {
      let n = t;
      for (const t of this.iterateCallbacks("cacheKeyWillBeUsed"))
        n = g(
          await t({
            mode: e,
            request: n,
            event: this.event,
            params: this.params,
          }),
        );
      this.l[s] = n;
    }
    return this.l[s];
  }
  hasCallback(t) {
    for (const e of this.p.plugins) if (t in e) return !0;
    return !1;
  }
  async runCallbacks(t, e) {
    for (const s of this.iterateCallbacks(t)) await s(e);
  }
  *iterateCallbacks(t) {
    for (const e of this.p.plugins)
      if ("function" == typeof e[t]) {
        const s = this.q.get(e),
          n = (n) => {
            const r = Object.assign(Object.assign({}, n), { state: s });
            return e[t](r);
          };
        yield n;
      }
  }
  waitUntil(t) {
    return (this.v.push(t), t);
  }
  async doneWaiting() {
    let t;
    for (; (t = this.v.shift());) await t;
  }
  destroy() {
    this.m.resolve(null);
  }
  async R(t) {
    let e = t,
      s = !1;
    for (const t of this.iterateCallbacks("cacheWillUpdate"))
      if (
        ((e =
          (await t({
            request: this.request,
            response: e,
            event: this.event,
          })) || void 0),
        (s = !0),
        !e)
      )
        break;
    return (s || (e && 200 !== e.status && (e = void 0)), e);
  }
}
class v {
  constructor(t = {}) {
    ((this.cacheName = f(t.cacheName)),
      (this.plugins = t.plugins || []),
      (this.fetchOptions = t.fetchOptions),
      (this.matchOptions = t.matchOptions));
  }
  handle(t) {
    const [e] = this.handleAll(t);
    return e;
  }
  handleAll(t) {
    t instanceof FetchEvent && (t = { event: t, request: t.request });
    const e = t.event,
      s = "string" == typeof t.request ? new Request(t.request) : t.request,
      n = "params" in t ? t.params : void 0,
      r = new y(this, { event: e, request: s, params: n }),
      i = this.O(r, s, e);
    return [i, this.B(i, r, s, e)];
  }
  async O(t, s, n) {
    let r;
    await t.runCallbacks("handlerWillStart", { event: n, request: s });
    try {
      if (((r = await this.I(s, t)), !r || "error" === r.type))
        throw new e("no-response", { url: s.url });
    } catch (e) {
      if (e instanceof Error)
        for (const i of t.iterateCallbacks("handlerDidError"))
          if (((r = await i({ error: e, event: n, request: s })), r)) break;
      if (!r) throw e;
    }
    for (const e of t.iterateCallbacks("handlerWillRespond"))
      r = await e({ event: n, request: s, response: r });
    return r;
  }
  async B(t, e, s, n) {
    let r, i;
    try {
      r = await t;
    } catch (i) {}
    try {
      (await e.runCallbacks("handlerDidRespond", {
        event: n,
        request: s,
        response: r,
      }),
        await e.doneWaiting());
    } catch (t) {
      t instanceof Error && (i = t);
    }
    if (
      (await e.runCallbacks("handlerDidComplete", {
        event: n,
        request: s,
        response: r,
        error: i,
      }),
      e.destroy(),
      i)
    )
      throw i;
  }
}
class b extends v {
  async I(t, s) {
    let n,
      r = await s.cacheMatch(t);
    if (!r)
      try {
        r = await s.fetchAndCachePut(t);
      } catch (t) {
        t instanceof Error && (n = t);
      }
    if (!r) throw new e("no-response", { url: t.url, error: n });
    return r;
  }
}
function D(t) {
  t.then(() => {});
}
function q() {
  return (
    (q = Object.assign
      ? Object.assign.bind()
      : function (t) {
          for (var e = 1; e < arguments.length; e++) {
            var s = arguments[e];
            for (var n in s) ({}).hasOwnProperty.call(s, n) && (t[n] = s[n]);
          }
          return t;
        }),
    q.apply(null, arguments)
  );
}
let E, x;
const R = new WeakMap(),
  O = new WeakMap(),
  B = new WeakMap(),
  I = new WeakMap(),
  k = new WeakMap();
let N = {
  get(t, e, s) {
    if (t instanceof IDBTransaction) {
      if ("done" === e) return O.get(t);
      if ("objectStoreNames" === e) return t.objectStoreNames || B.get(t);
      if ("store" === e)
        return s.objectStoreNames[1]
          ? void 0
          : s.objectStore(s.objectStoreNames[0]);
    }
    return T(t[e]);
  },
  set: (t, e, s) => ((t[e] = s), !0),
  has: (t, e) =>
    (t instanceof IDBTransaction && ("done" === e || "store" === e)) || e in t,
};
function j(t) {
  return t !== IDBDatabase.prototype.transaction ||
    "objectStoreNames" in IDBTransaction.prototype
    ? (
        x ||
        (x = [
          IDBCursor.prototype.advance,
          IDBCursor.prototype.continue,
          IDBCursor.prototype.continuePrimaryKey,
        ])
      ).includes(t)
      ? function (...e) {
          return (t.apply(S(this), e), T(R.get(this)));
        }
      : function (...e) {
          return T(t.apply(S(this), e));
        }
    : function (e, ...s) {
        const n = t.call(S(this), e, ...s);
        return (B.set(n, e.sort ? e.sort() : [e]), T(n));
      };
}
function C(t) {
  return "function" == typeof t
    ? j(t)
    : (t instanceof IDBTransaction &&
        (function (t) {
          if (O.has(t)) return;
          const e = new Promise((e, s) => {
            const n = () => {
                (t.removeEventListener("complete", r),
                  t.removeEventListener("error", i),
                  t.removeEventListener("abort", i));
              },
              r = () => {
                (e(), n());
              },
              i = () => {
                (s(t.error || new DOMException("AbortError", "AbortError")),
                  n());
              };
            (t.addEventListener("complete", r),
              t.addEventListener("error", i),
              t.addEventListener("abort", i));
          });
          O.set(t, e);
        })(t),
      (e = t),
      (
        E ||
        (E = [IDBDatabase, IDBObjectStore, IDBIndex, IDBCursor, IDBTransaction])
      ).some((t) => e instanceof t)
        ? new Proxy(t, N)
        : t);
  var e;
}
function T(t) {
  if (t instanceof IDBRequest)
    return (function (t) {
      const e = new Promise((e, s) => {
        const n = () => {
            (t.removeEventListener("success", r),
              t.removeEventListener("error", i));
          },
          r = () => {
            (e(T(t.result)), n());
          },
          i = () => {
            (s(t.error), n());
          };
        (t.addEventListener("success", r), t.addEventListener("error", i));
      });
      return (
        e
          .then((e) => {
            e instanceof IDBCursor && R.set(e, t);
          })
          .catch(() => {}),
        k.set(e, t),
        e
      );
    })(t);
  if (I.has(t)) return I.get(t);
  const e = C(t);
  return (e !== t && (I.set(t, e), k.set(e, t)), e);
}
const S = (t) => k.get(t);
const A = ["get", "getKey", "getAll", "getAllKeys", "count"],
  M = ["put", "add", "delete", "clear"],
  W = new Map();
function P(t, e) {
  if (!(t instanceof IDBDatabase) || e in t || "string" != typeof e) return;
  if (W.get(e)) return W.get(e);
  const s = e.replace(/FromIndex$/, ""),
    n = e !== s,
    r = M.includes(s);
  if (
    !(s in (n ? IDBIndex : IDBObjectStore).prototype) ||
    (!r && !A.includes(s))
  )
    return;
  const i = async function (t, ...e) {
    const i = this.transaction(t, r ? "readwrite" : "readonly");
    let a = i.store;
    return (
      n && (a = a.index(e.shift())),
      (await Promise.all([a[s](...e), r && i.done]))[0]
    );
  };
  return (W.set(e, i), i);
}
N = ((t) =>
  q({}, t, {
    get: (e, s, n) => P(e, s) || t.get(e, s, n),
    has: (e, s) => !!P(e, s) || t.has(e, s),
  }))(N);
try {
  self["workbox:expiration:6.5.4"] && _();
} catch (t) {}
const U = "cache-entries",
  L = (t) => {
    const e = new URL(t, location.href);
    return ((e.hash = ""), e.href);
  };
class F {
  constructor(t) {
    ((this.k = null), (this.N = t));
  }
  j(t) {
    const e = t.createObjectStore(U, { keyPath: "id" });
    (e.createIndex("cacheName", "cacheName", { unique: !1 }),
      e.createIndex("timestamp", "timestamp", { unique: !1 }));
  }
  _(t) {
    (this.j(t),
      this.N &&
        (function (t, { blocked: e } = {}) {
          const s = indexedDB.deleteDatabase(t);
          (e && s.addEventListener("blocked", (t) => e(t.oldVersion, t)),
            T(s).then(() => {}));
        })(this.N));
  }
  async setTimestamp(t, e) {
    const s = {
        url: (t = L(t)),
        timestamp: e,
        cacheName: this.N,
        id: this.C(t),
      },
      n = (await this.getDb()).transaction(U, "readwrite", {
        durability: "relaxed",
      });
    (await n.store.put(s), await n.done);
  }
  async getTimestamp(t) {
    const e = await this.getDb(),
      s = await e.get(U, this.C(t));
    return null == s ? void 0 : s.timestamp;
  }
  async expireEntries(t, e) {
    const s = await this.getDb();
    let n = await s
      .transaction(U)
      .store.index("timestamp")
      .openCursor(null, "prev");
    const r = [];
    let i = 0;
    for (; n;) {
      const s = n.value;
      (s.cacheName === this.N &&
        ((t && s.timestamp < t) || (e && i >= e) ? r.push(n.value) : i++),
        (n = await n.continue()));
    }
    const a = [];
    for (const t of r) (await s.delete(U, t.id), a.push(t.url));
    return a;
  }
  C(t) {
    return this.N + "|" + L(t);
  }
  async getDb() {
    return (
      this.k ||
        (this.k = await (function (
          t,
          e,
          { blocked: s, upgrade: n, blocking: r, terminated: i } = {},
        ) {
          const a = indexedDB.open(t, e),
            o = T(a);
          return (
            n &&
              a.addEventListener("upgradeneeded", (t) => {
                n(T(a.result), t.oldVersion, t.newVersion, T(a.transaction), t);
              }),
            s &&
              a.addEventListener("blocked", (t) =>
                s(t.oldVersion, t.newVersion, t),
              ),
            o
              .then((t) => {
                (i && t.addEventListener("close", () => i()),
                  r &&
                    t.addEventListener("versionchange", (t) =>
                      r(t.oldVersion, t.newVersion, t),
                    ));
              })
              .catch(() => {}),
            o
          );
        })("workbox-expiration", 1, { upgrade: this._.bind(this) })),
      this.k
    );
  }
}
class $ {
  constructor(t, e = {}) {
    ((this.T = !1),
      (this.S = !1),
      (this.A = e.maxEntries),
      (this.M = e.maxAgeSeconds),
      (this.W = e.matchOptions),
      (this.N = t),
      (this.P = new F(t)));
  }
  async expireEntries() {
    if (this.T) return void (this.S = !0);
    this.T = !0;
    const t = this.M ? Date.now() - 1e3 * this.M : 0,
      e = await this.P.expireEntries(t, this.A),
      s = await self.caches.open(this.N);
    for (const t of e) await s.delete(t, this.W);
    ((this.T = !1), this.S && ((this.S = !1), D(this.expireEntries())));
  }
  async updateTimestamp(t) {
    await this.P.setTimestamp(t, Date.now());
  }
  async isURLExpired(t) {
    if (this.M) {
      const e = await this.P.getTimestamp(t),
        s = Date.now() - 1e3 * this.M;
      return void 0 === e || e < s;
    }
    return !1;
  }
  async delete() {
    ((this.S = !1), await this.P.expireEntries(1 / 0));
  }
}
class G {
  constructor(t = {}) {
    ((this.cachedResponseWillBeUsed = async ({
      event: t,
      request: e,
      cacheName: s,
      cachedResponse: n,
    }) => {
      if (!n) return null;
      const r = this.U(n),
        i = this.L(s);
      D(i.expireEntries());
      const a = i.updateTimestamp(e.url);
      if (t)
        try {
          t.waitUntil(a);
        } catch (t) {}
      return r ? n : null;
    }),
      (this.cacheDidUpdate = async ({ cacheName: t, request: e }) => {
        const s = this.L(t);
        (await s.updateTimestamp(e.url), await s.expireEntries());
      }),
      (this.F = t),
      (this.M = t.maxAgeSeconds),
      (this.$ = new Map()),
      t.purgeOnQuotaError &&
        (function (t) {
          d.add(t);
        })(() => this.deleteCacheAndMetadata()));
  }
  L(t) {
    if (t === f()) throw new e("expire-custom-caches-only");
    let s = this.$.get(t);
    return (s || ((s = new $(t, this.F)), this.$.set(t, s)), s);
  }
  U(t) {
    if (!this.M) return !0;
    const e = this.G(t);
    if (null === e) return !0;
    return e >= Date.now() - 1e3 * this.M;
  }
  G(t) {
    if (!t.headers.has("date")) return null;
    const e = t.headers.get("date"),
      s = new Date(e).getTime();
    return isNaN(s) ? null : s;
  }
  async deleteCacheAndMetadata() {
    for (const [t, e] of this.$)
      (await self.caches.delete(t), await e.delete());
    this.$ = new Map();
  }
}
(importScripts("/clear-legacy-api-cache.js"),
  self.skipWaiting(),
  self.addEventListener("activate", () => self.clients.claim()),
  c(
    ({ url: t, sameOrigin: e }) =>
      e &&
      (t.pathname.startsWith("/api/provider-translation-assets/") ||
        (("/provider-translation-runtime.mjs" === t.pathname ||
          "/provider-translation-onnx.mjs" === t.pathname) &&
          t.searchParams.has("pack"))),
    new b({
      cacheName: "kriyopay-offline-translation-v1",
      plugins: [
        new (class {
          constructor(t) {
            ((this.cacheWillUpdate = async ({ response: t }) =>
              this.H.isResponseCacheable(t) ? t : null),
              (this.H = new h(t)));
          }
        })({ statuses: [200] }),
      ],
    }),
    "GET",
  ),
  c(
    ({ url: t, request: e }) =>
      /\/api\/v1(?:\/|$)/i.test(t.pathname) ||
      ["Authorization", "X-Workspace", "X-Branch"].some((t) =>
        e.headers.has(t),
      ),
    new (class extends v {
      constructor(t = {}) {
        (super(t), (this.K = t.networkTimeoutSeconds || 0));
      }
      async I(t, s) {
        let n, r;
        try {
          const e = [s.fetch(t)];
          if (this.K) {
            const t = m(1e3 * this.K);
            e.push(t);
          }
          if (((r = await Promise.race(e)), !r))
            throw new Error(
              `Timed out the network response after ${this.K} seconds.`,
            );
        } catch (t) {
          t instanceof Error && (n = t);
        }
        if (!r) throw new e("no-response", { url: t.url, error: n });
        return r;
      }
    })({ fetchOptions: { cache: "no-store" }, plugins: [] }),
    "GET",
  ),
  c(
    /^https:\/\/fonts\.googleapis\.com\/.*/i,
    new b({
      cacheName: "google-fonts",
      plugins: [new G({ maxEntries: 4, maxAgeSeconds: 31536e3 })],
    }),
    "GET",
  ),
  c(
    /^https:\/\/fonts\.gstatic\.com\/.*/i,
    new b({
      cacheName: "google-fonts-static",
      plugins: [new G({ maxEntries: 4, maxAgeSeconds: 31536e3 })],
    }),
    "GET",
  ),
  c(
    /\.(?:png|jpg|jpeg|svg|webp|ico)$/i,
    new b({
      cacheName: "images",
      plugins: [new G({ maxEntries: 100, maxAgeSeconds: 2592e3 })],
    }),
    "GET",
  ));
//# sourceMappingURL=sw.js.map
